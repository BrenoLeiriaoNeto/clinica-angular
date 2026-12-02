import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DoctorOccupancySummary } from '../../utils/dashboard-utils';
import { DoctorOccupancyCard } from './doctor-occupancy-card';

describe('DoctorOccupancyCard', () => {
  let fixture: ComponentFixture<DoctorOccupancyCard>;

  const mockSummary: DoctorOccupancySummary = {
    medico: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    },
    ocupados: 5,
    totalSlots: 19,
    ocupacaoPercent: 26,
    emAtendimento: null,
    aguardandoCount: 2,
    proximoAgendamento: {
      id: 'ag-1',
      paciente_id: 'pac-1',
      medico_id: 'med-1',
      data_hora_inicio: '2026-11-30T14:00:00Z',
      data_hora_fim: '2026-11-30T14:30:00Z',
      status: 'CONFIRMADO',
      motivo_alteracao: null,
      horario_sugerido_paciente: null,
      cobrar_taxa_cancelamento: false,
      observacoes: null,
      classificacao_triagem: 'URGENTE',
      notas_triagem: null,
      criado_em: '2026-11-30T10:00:00Z',
      atualizado_em: '2026-11-30T10:00:00Z',
      paciente: {
        id: 'pac-1',
        nome_completo: 'Lucas Mendes',
        email: 'paciente@medicore.com',
        documento: '***.482.910-**',
        telefone: '(11) 99123-4567',
        data_nascimento: '1994-05-18',
      },
    },
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DoctorOccupancyCard],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(DoctorOccupancyCard);
  });

  it('exibe ocupação, barra de progresso acessível e link filtrado para o médico', () => {
    fixture.componentRef.setInput('summary', mockSummary);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Dr. Henrique Vasconcelos');
    expect(el.textContent).toContain('2 aguardando');
    expect(el.textContent).toContain('5 / 19 horários');
    expect(el.textContent).toContain('Lucas Mendes');

    const progressbar = el.querySelector('[role="progressbar"]');
    expect(progressbar?.getAttribute('aria-valuenow')).toBe('26');
    expect(progressbar?.getAttribute('aria-label')).toContain('Dr. Henrique Vasconcelos');
    expect(progressbar?.getAttribute('aria-label')).toContain('26%');

    const link = el.querySelector('a') as HTMLAnchorElement | null;
    expect(link?.getAttribute('href')).toBe('/agendamentos?medicoId=med-1');
  });

  it('destaca estado ao vivo quando há consulta em andamento', () => {
    fixture.componentRef.setInput('summary', {
      ...mockSummary,
      emAtendimento: {
        ...mockSummary.proximoAgendamento!,
        status: 'EM_ATENDIMENTO',
      },
    } satisfies DoctorOccupancySummary);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.doctor-card--live')).toBeTruthy();
    expect(el.textContent).toContain('Em atendimento');
    expect(el.textContent).toContain('No consultório agora:');
    expect(el.textContent).toContain('Lucas Mendes');
  });

  it('exibe estado Disponível e especialidade padrão quando não há atendimentos pendentes', () => {
    fixture.componentRef.setInput('summary', {
      ...mockSummary,
      medico: {
        ...mockSummary.medico,
        especialidade: null,
      },
      ocupados: 0,
      ocupacaoPercent: 0,
      emAtendimento: null,
      aguardandoCount: 0,
      proximoAgendamento: null,
    } satisfies DoctorOccupancySummary);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.doctor-card--live')).toBeNull();
    expect(el.textContent).toContain('Clínica Geral');
    expect(el.textContent).toContain('Disponível');
    expect(el.textContent).toContain('Sem atendimentos pendentes hoje');
    expect(el.textContent).toContain('0 / 19 horários');
  });
});
