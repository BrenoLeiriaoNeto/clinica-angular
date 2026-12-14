import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import {
  inferValidadeDias,
  isReceituarioValidForUse,
  RECEITUARIO_VALIDADE_OPTIONS,
  ReceituarioItemDraft,
  ReceituarioItemFormModel,
} from '../../models/receituario.model';
import { DatePipe } from '@angular/common';
import { InputText } from '@openng/optimus-ui/inputtext';
import { MessageService } from '@openng/optimus-ui/api';
import { ReceituariosService } from '../../services/receituarios.service';
import { MedicamentosService } from '../../../estoque/services/medicamentos.service';
import { Consulta } from '../../models/consulta.model';
import { Medicamento } from '../../../estoque/models/estoque.model';
import { form, max, maxLength, min, minLength, required, FormField } from '@angular/forms/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { Message } from '@openng/optimus-ui/message';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { ClockService } from '../../../../core/time/clock.service';
import { PdfReportService } from '../../../../core/reports/pdf-report.service';
import {
  buildReceituarioFilename,
  buildReceituarioPdf,
} from '../../reports/receituario-pdf.builder';

const EMPTY_ITEM_FORM: ReceituarioItemFormModel = {
  medicamento_nome: '',
  dosagem: '',
  frequencia: '',
  duracao_dias: 7,
  instrucoes: '',
};

@Component({
  imports: [DatePipe, InputText, Dialog, Button, FormField, Message, StatusBadge, Tooltip],
  selector: 'app-receituario-panel',
  styleUrl: './receituario-panel.scss',
  templateUrl: './receituario-panel.html',
})
export class ReceituarioPanel implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly clock = inject(ClockService);
  protected readonly pdfService = inject(PdfReportService);
  protected readonly receituariosService = inject(ReceituariosService);
  protected readonly medicamentosService = inject(MedicamentosService);

  private localCounter = 0;
  private lastHydrateSignature: string | null = null;

  readonly consulta = input.required<Consulta>();
  readonly pacienteNome = input('Paciente');
  readonly alergias = input<string | null>(null);
  readonly pacienteDocumento = input<string | null>(null);

  protected readonly validadeOptions = RECEITUARIO_VALIDADE_OPTIONS;
  protected readonly validadeDias = signal<number>(30);
  protected readonly observacoesGerais = signal('');
  protected readonly draftItems = signal<ReceituarioItemDraft[]>([]);
  protected readonly hasUnsavedChanges = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly selectedCatalogMed = signal<Medicamento | null>(null);
  protected readonly confirmRemoveVisible = signal(false);
  protected readonly exportingAction = signal<'OPEN' | 'DOWNLOAD' | null>(null);

  protected readonly itemModel = signal<ReceituarioItemFormModel>({ ...EMPTY_ITEM_FORM });

  protected readonly itemForm = form(this.itemModel, (path) => {
    required(path.medicamento_nome, { message: 'Informe o nome do medicamento.' });
    minLength(path.medicamento_nome, 2, { message: 'Mínimo de 2 caracteres.' });
    maxLength(path.medicamento_nome, 150, { message: 'Limite de 150 caracteres.' });

    required(path.dosagem, { message: 'Informe a dosagem (ex: 1 comprimido 500mg).' });
    maxLength(path.dosagem, 120, { message: 'Limite de 120 caracteres.' });

    required(path.frequencia, { message: 'Informe a frequência (ex: A cada 8 horas).' });
    maxLength(path.frequencia, 120, { message: 'Limite de 120 caracteres.' });

    required(path.duracao_dias, { message: 'Informe a duração em dias.' });
    min(path.duracao_dias, 1, { message: 'Mínimo de 1 dia.' });
    max(path.duracao_dias, 365, { message: 'Máximo de 365 dias.' });

    maxLength(path.instrucoes, 500, { message: 'Limite de 500 caracteres.' });
  });

  protected readonly isFinalized = computed(() => this.consulta().finalizada_em !== null);

  protected readonly receituarioAtual = computed(() => {
    const consultaId = this.consulta().id;

    if (this.receituariosService.loadedConsultaId() !== consultaId) return null;

    return this.receituariosService.currentReceituario();
  });

  protected readonly catalogSuggestions = computed(() => {
    if (this.selectedCatalogMed()) return [];

    const query = this.itemModel().medicamento_nome.trim().toLowerCase();
    const ativos = this.medicamentosService.medicamentos().filter((m) => m.ativo);

    if (!query) return ativos.slice(0, 5);

    return ativos
      .filter(
        (m) =>
          m.nome.toLowerCase().includes(query) ||
          m.principio_ativo.toLowerCase().includes(query) ||
          m.codigo_sku.toLowerCase().includes(query),
      )
      .slice(0, 6);
  });

  protected readonly canExportCurrentPdf = computed(() => {
    const rec = this.receituarioAtual();

    return rec !== null && isReceituarioValidForUse(rec, this.clock.now());
  });

  protected async onExportPdf(action: 'OPEN' | 'DOWNLOAD'): Promise<void> {
    const rec = this.receituarioAtual();
    if (!rec) return;

    const cons = this.consulta();
    const diagnosticoResumo = cons.diagnostico
      ? cons.cid_codigo
        ? `[${cons.cid_codigo}] ${cons.diagnostico}`
        : cons.diagnostico
      : null;

    this.exportingAction.set(action);
    try {
      const now = this.clock.now();
      const doc = buildReceituarioPdf({
        receituario: rec,
        pacienteNome: this.pacienteNome(),
        pacienteDocumento: this.pacienteDocumento(),
        diagnosticoResumo,
        geradoEm: now,
      });

      if (action === 'OPEN') {
        await this.pdfService.openPdf(doc);
      } else {
        await this.pdfService.downloadPdf(
          doc,
          buildReceituarioFilename(this.pacienteNome(), rec.emitido_em, now),
        );
      }
    } catch (err: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'Não foi possível gerar o PDF',
        detail: err instanceof Error ? err.message : 'Tente novamente em instantes.',
      });
    } finally {
      this.exportingAction.set(null);
    }
  }

  constructor() {
    effect((onCleanup) => {
      const consultaId = this.consulta().id;

      untracked(() => {
        this.submitError.set(null);
        this.lastHydrateSignature = null;
        this.selectedCatalogMed.set(null);
        this.itemForm().reset({ ...EMPTY_ITEM_FORM });
        this.confirmRemoveVisible.set(false);

        const sub = this.receituariosService
          .loadByConsultaId(consultaId)
          .subscribe({ error: () => undefined });

        onCleanup(() => sub.unsubscribe());
      });
    });

    effect(() => {
      const consultaId = this.consulta().id;
      const loadedId = this.receituariosService.loadedConsultaId();
      const rec = this.receituarioAtual();

      if (loadedId !== consultaId) return;

      const signature = rec
        ? `${rec.id}|${rec.emitido_em}|${rec.itens?.length ?? 0}`
        : `EMPTY|${consultaId}`;

      if (signature === this.lastHydrateSignature) return;
      this.lastHydrateSignature = signature;

      untracked(() => {
        if (!rec) {
          this.draftItems.set([]);
          this.observacoesGerais.set('');
          this.validadeDias.set(30);
          this.hasUnsavedChanges.set(false);
          return;
        }

        this.validadeDias.set(inferValidadeDias(rec.emitido_em, rec.validade_ate));
        this.observacoesGerais.set(rec.observacoes_gerais ?? '');
        this.draftItems.set(
          (rec.itens ?? []).map((item) => ({
            localId: item.id,
            medicamento_id: item.medicamento_id,
            medicamento_nome: item.medicamento_nome,
            dosagem: item.dosagem,
            frequencia: item.frequencia,
            duracao_dias: item.duracao_dias,
            instrucoes: item.instrucoes,
            estoqueResumo: item.medicamento
              ? {
                  quantidade_atual: item.medicamento.quantidade_atual,
                  status: item.medicamento.status,
                  unidade_medida: item.medicamento.unidade_medida,
                }
              : null,
          })),
        );
        this.hasUnsavedChanges.set(false);
      });
    });
  }

  ngOnInit(): void {
    if (this.medicamentosService.medicamentos().length === 0) {
      this.medicamentosService
        .loadMedicamentos()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  protected onSelectCatalogMed(med: Medicamento): void {
    this.selectedCatalogMed.set(med);
    this.itemModel.update((prev) => ({
      ...prev,
      medicamento_nome: med.nome,
    }));
  }

  protected onClearCatalogMed(): void {
    this.selectedCatalogMed.set(null);
    this.itemModel.update((prev) => ({
      ...prev,
      medicamento_nome: '',
    }));
  }

  protected onMedicamentoNameInput(): void {
    const selected = this.selectedCatalogMed();
    if (selected && this.itemModel().medicamento_nome.trim() !== selected.nome)
      this.selectedCatalogMed.set(null);
  }

  protected onValidadeChange(event: Event): void {
    const val = Number((event.target as HTMLSelectElement).value);

    if (!Number.isNaN(val)) {
      this.validadeDias.set(val);
      this.hasUnsavedChanges.set(true);
    }
  }

  protected onObservacoesChange(event: Event): void {
    this.observacoesGerais.set((event.target as HTMLTextAreaElement).value);
    this.hasUnsavedChanges.set(true);
  }

  protected onAddItem(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    if (this.isFinalized()) return;

    this.itemForm.medicamento_nome().markAsTouched();
    this.itemForm.dosagem().markAsTouched();
    this.itemForm.frequencia().markAsTouched();
    this.itemForm.duracao_dias().markAsTouched();
    this.itemForm.instrucoes().markAsTouched();

    if (this.itemForm().invalid()) return;

    const value = this.itemModel();
    const med = this.selectedCatalogMed();

    const newItem: ReceituarioItemDraft = {
      localId: `draft-${++this.localCounter}`,
      medicamento_id: med?.id ?? null,
      medicamento_nome: med ? med.nome : value.medicamento_nome.trim(),
      dosagem: value.dosagem.trim(),
      frequencia: value.frequencia.trim(),
      duracao_dias: Math.trunc(value.duracao_dias),
      instrucoes: value.instrucoes.trim() || null,
      estoqueResumo: med
        ? {
            quantidade_atual: med.quantidade_atual,
            status: med.status,
            unidade_medida: med.unidade_medida,
          }
        : null,
    };

    this.draftItems.update((prev) => [...prev, newItem]);
    this.hasUnsavedChanges.set(true);
    this.selectedCatalogMed.set(null);
    this.itemForm().reset({ ...EMPTY_ITEM_FORM });
  }

  protected onRemoveItem(localId: string): void {
    if (this.isFinalized()) return;

    this.draftItems.update((prev) => prev.filter((item) => item.localId !== localId));
    this.hasUnsavedChanges.set(true);
  }

  protected onSaveReceituario(): void {
    this.submitError.set(null);
    if (this.isFinalized()) return;

    const items = this.draftItems();
    if (items.length === 0) {
      this.submitError.set('Adicione ao menos um medicamento antes de salvar o receituário.');
      return;
    }

    this.receituariosService
      .salvarReceituario({
        consulta_id: this.consulta().id,
        validade_dias: this.validadeDias(),
        observacoes_gerais: this.observacoesGerais().trim() || null,
        itens: items.map((i) => ({
          medicamento_id: i.medicamento_id,
          medicamento_nome: i.medicamento_nome,
          dosagem: i.dosagem,
          frequencia: i.frequencia,
          duracao_dias: i.duracao_dias,
          instrucoes: i.instrucoes,
        })),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.hasUnsavedChanges.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Receituário salvo',
            detail: `Prescrição de ${this.pacienteNome()} atualizada com ${items.length} item(ns).`,
          });
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível salvar o receituário.',
          );
        },
      });
  }

  protected onRequestRemoveReceituario(): void {
    if (this.isFinalized() || !this.receituarioAtual()) return;
    this.confirmRemoveVisible.set(true);
  }

  protected confirmRemoveReceituario(): void {
    this.submitError.set(null);
    if (this.isFinalized() || !this.receituarioAtual()) return;

    this.receituariosService
      .removerReceituario(this.consulta().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.confirmRemoveVisible.set(false);
          this.draftItems.set([]);
          this.observacoesGerais.set('');
          this.hasUnsavedChanges.set(false);
          this.messageService.add({
            severity: 'info',
            summary: 'Receituário removido',
            detail: 'A consulta seguirá sem prescrição de medicamentos.',
          });
        },
        error: (err: unknown) => {
          this.confirmRemoveVisible.set(false);
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível remover o receituário.',
          );
        },
      });
  }
}
