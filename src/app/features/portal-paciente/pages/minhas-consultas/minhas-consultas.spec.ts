import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MinhasConsultasPage } from './minhas-consultas';

describe('MinhasConsultas', () => {
  let component: MinhasConsultasPage;
  let fixture: ComponentFixture<MinhasConsultasPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MinhasConsultasPage],
    }).compileComponents();

    fixture = TestBed.createComponent(MinhasConsultasPage);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
