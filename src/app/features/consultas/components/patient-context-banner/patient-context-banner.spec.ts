import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { PatientContextBanner } from './patient-context-banner';

describe('PatientContextBanner', () => {
  let fixture: ComponentFixture<PatientContextBanner>;

  const mockAgendamento: Agendamento = {
    id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: '2026-12-02T14:00:00Z',
    data_hora_fim: '2026-12-02T14:30:00Z',
    status: 'CONFIRMADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: null,
    classificacao_triagem: 'URGENTE',
    notas_triagem: 'PA 150x95 mmHg',
    criado_em: '2026-12-02T10:00:00Z',
    atualizado_em: '2026-12-02T10:00:00Z',
    paciente: {
      id: 'pac-1',
      nome_completo: 'Lucas Mendes',
      email: 'paciente@medicore.com',
      documento: '***.482.910-**',
      telefone: '(11) 99123-4567',
      data_nascimento: '1994-05-18',
    },
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PatientContextBanner],
    }).compileComponents();

    fixture = TestBed.createComponent(PatientContextBanner);
  });

  it('exibe dados do paciente, triagem, alergias e emite startConsultation', () => {
    const startSpy = vi.fn();
    fixture.componentRef.setInput('agendamento', mockAgendamento);
    fixture.componentRef.setInput('tipoSanguineo', 'O+');
    fixture.componentRef.setInput('alergias', 'Dipirona sódica');
    fixture.componentInstance.startConsultation.subscribe(startSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Tipo O+');
    expect(el.textContent).toContain('PA 150x95 mmHg');
    expect(el.textContent).toContain('Dipirona sódica');

    const startBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Iniciar Atendimento'),
    );
    expect(startBtn).toBeTruthy();
    startBtn!.click();

    expect(startSpy).toHaveBeenCalledWith(mockAgendamento);
  });
});
