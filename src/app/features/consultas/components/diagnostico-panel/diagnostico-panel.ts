import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MessageService } from '@openng/optimus-ui/api';
import { ConsultasService } from '../../services/consultas.service';
import { Consulta, DiagnosticoFormModel } from '../../models/consulta.model';
import { form, maxLength, minLength, required, FormField } from '@angular/forms/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Message } from '@openng/optimus-ui/message';
import { DatePipe } from '@angular/common';
import { InputText } from '@openng/optimus-ui/inputtext';
import { ClockService } from '../../../../core/time/clock.service';
import { PdfReportService } from '../../../../core/reports/pdf-report.service';
import {
  buildDiagnosticoFilename,
  buildDiagnosticoPdf,
} from '../../reports/diagnostico-pdf.builder';
import { Anamnese } from '../../models/anamnese.model';

@Component({
  imports: [DatePipe, InputText, Button, Dialog, FormField, Message],
  selector: 'app-diagnostico-panel',
  styleUrl: './diagnostico-panel.scss',
  templateUrl: './diagnostico-panel.html',
})
export class DiagnosticoPanel {
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly clock = inject(ClockService);
  protected readonly pdfService = inject(PdfReportService);
  protected readonly consultasService = inject(ConsultasService);

  private lastSyncedSignature: string | null = null;

  readonly consulta = input.required<Consulta>();
  readonly pacienteNome = input('Paciente');
  readonly pacienteDocumento = input<string | null>(null);
  readonly anamnese = input<Anamnese | null>(null);
  readonly consultaFinalized = output<Consulta>();

  protected readonly submitError = signal<string | null>(null);
  protected readonly confirmFinishVisible = signal(false);
  protected readonly exportingAction = signal<'OPEN' | 'DOWNLOAD' | null>(null);

  protected readonly isFinalized = computed(() => this.consulta().finalizada_em !== null);

  protected readonly formModel = signal<DiagnosticoFormModel>({
    queixa_evolucao: '',
    diagnostico: '',
    cid_codigo: '',
    conduta_orientacoes: '',
  });

  protected readonly diagnosticoForm = form(this.formModel, (path) => {
    maxLength(path.queixa_evolucao, 2500, { message: 'Limite de 2500 caracteres.' });
    required(path.diagnostico, { message: 'Informe o diagnóstico clínico para finalizar.' });
    minLength(path.diagnostico, 5, {
      message: 'O diagnóstico deve conter ao menos 5 caracteres.',
    });
    maxLength(path.diagnostico, 2500, { message: 'Limite de 2500 caracteres.' });
    maxLength(path.cid_codigo, 15, { message: 'Código CID-10 deve ter no máximo 15 caracteres.' });
    maxLength(path.conduta_orientacoes, 2500, { message: 'Limite de 2500 caracteres.' });
  });

  protected async onExportLaudo(action: 'OPEN' | 'DOWNLOAD'): Promise<void> {
    const cons = this.consulta();
    if (!cons.finalizada_em) return;

    this.exportingAction.set(action);
    try {
      const now = this.clock.now();
      const doc = buildDiagnosticoPdf({
        consulta: cons,
        pacienteNome: this.pacienteNome(),
        pacienteDocumento: this.pacienteDocumento(),
        geradoEm: now,
        anamnese: this.anamnese(),
      });

      if (action === 'OPEN') {
        await this.pdfService.openPdf(doc);
      } else {
        await this.pdfService.downloadPdf(
          doc,
          buildDiagnosticoFilename(this.pacienteNome(), cons.finalizada_em, now),
        );
      }
    } catch (err: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'Não foi possível gerar o laudo',
        detail: err instanceof Error ? err.message : 'Tente novamente em instantes.',
      });
    } finally {
      this.exportingAction.set(null);
    }
  }

  constructor() {
    effect(() => {
      const current = this.consulta();
      const signature = `${current.id}|${current.atualizado_em}|${current.finalizada_em ?? 'OPEN'}`;

      if (signature === this.lastSyncedSignature) return;
      this.lastSyncedSignature = signature;

      untracked(() => {
        this.submitError.set(null);
        this.confirmFinishVisible.set(false);
        this.diagnosticoForm().reset({
          queixa_evolucao: current.queixa_evolucao ?? '',
          diagnostico: current.diagnostico ?? '',
          cid_codigo: current.cid_codigo ?? '',
          conduta_orientacoes: current.conduta_orientacoes ?? '',
        });
      });
    });
  }

  protected onSaveDraft(): void {
    this.submitError.set(null);
    if (this.isFinalized()) return;

    const hasLengthError =
      this.diagnosticoForm.queixa_evolucao().invalid() ||
      this.diagnosticoForm.cid_codigo().invalid() ||
      this.diagnosticoForm.conduta_orientacoes().invalid() ||
      this.formModel().diagnostico.length > 2500;

    if (hasLengthError) {
      this.diagnosticoForm.queixa_evolucao().markAsTouched();
      this.diagnosticoForm.diagnostico().markAsTouched();
      this.diagnosticoForm.cid_codigo().markAsTouched();
      this.diagnosticoForm.conduta_orientacoes().markAsTouched();
      this.submitError.set('Um ou mais campos excederam o limite de caracteres.');
      return;
    }

    this.consultasService
      .salvarRascunho(this.consulta().id, this.formModel())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Rascunho salvo',
            detail: 'Anotações clínicas atualizadas.',
          });
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível salvar o rascunho.',
          );
        },
      });
  }

  protected onRequestFinish(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    if (this.isFinalized()) return;

    this.diagnosticoForm.queixa_evolucao().markAsTouched();
    this.diagnosticoForm.diagnostico().markAsTouched();
    this.diagnosticoForm.cid_codigo().markAsTouched();
    this.diagnosticoForm.conduta_orientacoes().markAsTouched();

    if (this.diagnosticoForm().invalid()) {
      this.submitError.set('Revise os campos obrigatórios antes de finalizar a consulta.');
      return;
    }

    this.confirmFinishVisible.set(true);
  }

  protected confirmFinalization(): void {
    this.submitError.set(null);

    this.consultasService
      .finalizarConsulta(this.consulta().id, this.formModel())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (finalized) => {
          this.confirmFinishVisible.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Consulta finalizada',
            detail: `Prontuário de ${this.pacienteNome()} encerrado e arquivado.`,
          });
          this.consultaFinalized.emit(finalized);
        },
        error: (err: unknown) => {
          this.confirmFinishVisible.set(false);
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível finalizar a consulta.',
          );
        },
      });
  }
}
