import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PacienteReagendarCancelarDialog } from './paciente-reagendar-cancelar-dialog';

describe('PacienteReagendarCancelarDialog', () => {
  let component: PacienteReagendarCancelarDialog;
  let fixture: ComponentFixture<PacienteReagendarCancelarDialog>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PacienteReagendarCancelarDialog],
    }).compileComponents();

    fixture = TestBed.createComponent(PacienteReagendarCancelarDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
