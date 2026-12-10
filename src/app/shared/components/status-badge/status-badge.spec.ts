import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Tag } from '@openng/optimus-ui/tag';
import { StatusBadge } from './status-badge';

describe('StatusBadge', () => {
  let fixture: ComponentFixture<StatusBadge>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatusBadge],
    }).compileComponents();

    fixture = TestBed.createComponent(StatusBadge);
  });

  it('renders translated label and updates reactively when status input changes', () => {
    fixture.componentRef.setInput('status', 'REPOSICAO');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe('Reposição Necessária');

    fixture.componentRef.setInput('status', 'NORMAL');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe('Estoque Normal');
  });

  it('maps severities accurately across clinical, stock and unknown statuses', () => {
    const cases: { status: string; expectedSeverity: string; expectedLabel: string }[] = [
      { status: 'ATIVO', expectedSeverity: 'success', expectedLabel: 'Ativo' },
      { status: 'REPOSICAO', expectedSeverity: 'danger', expectedLabel: 'Reposição Necessária' },
      { status: 'PENDENTE', expectedSeverity: 'warn', expectedLabel: 'Pendente' },
      { status: 'REEMITIDO', expectedSeverity: 'info', expectedLabel: 'Reemitido' },
      { status: 'STATUS_DESCONHECIDO', expectedSeverity: 'secondary', expectedLabel: 'STATUS_DESCONHECIDO' },
    ];

    for (const testCase of cases) {
      fixture.componentRef.setInput('status', testCase.status);
      fixture.detectChanges();

      const tagCmp = fixture.debugElement.query(By.directive(Tag)).componentInstance as Tag;
      expect(tagCmp.severity).toBe(testCase.expectedSeverity);
      expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe(
        testCase.expectedLabel,
      );
    }
  });
});
