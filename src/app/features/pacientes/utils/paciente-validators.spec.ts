import {
  calculateAge,
  formatCpf,
  formatDateOnlyBr,
  formatTelefone,
  getTodayIsoDate,
  isMaskedCpf,
  isValidCpf,
  isValidDataNascimento,
  isValidEmail,
  isValidTelefone,
} from './paciente-validators';

describe('paciente-validators', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns local YYYY-MM-DD in getTodayIsoDate', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 5, 14, 30, 0)); // 05/04/2026

    expect(getTodayIsoDate()).toBe('2026-04-05');
  });

  it('validates email addresses trimming surrounding spaces', () => {
    expect(isValidEmail('  paciente@medicore.com  ')).toBe(true);
    expect(isValidEmail('invalido')).toBe(false);
    expect(isValidEmail('sem-dominio@')).toBe(false);
    expect(isValidEmail('com espaco@medicore.com')).toBe(false);
  });

  it('validates CPF digits including repeated digits and check-digit edge cases', () => {
    expect(isValidCpf('52998224725')).toBe(true);
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('12345678909')).toBe(true);
    // CPF cujo resto gera check === 10 -> 0 no 1º e/ou 2º dígito
    expect(isValidCpf('11144477735')).toBe(true);
    expect(isValidCpf('00000000191')).toBe(true);

    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('1234567890')).toBe(false);
    expect(isValidCpf('52998224705')).toBe(false); // 1º dígito errado
    expect(isValidCpf('52998224720')).toBe(false); // 2º dígito errado
  });

  it('detects masked CPFs and formats standard CPFs without altering masked or incomplete values', () => {
    expect(isMaskedCpf('***.482.910-**')).toBe(true);
    expect(isMaskedCpf('529.982.247-25')).toBe(false);

    expect(formatCpf('52998224725')).toBe('529.982.247-25');
    expect(formatCpf('  ***.482.910-**  ')).toBe('***.482.910-**');
    expect(formatCpf(' 12345 ')).toBe('12345');
  });

  it('validates and formats 10-digit landline and 11-digit mobile phones', () => {
    expect(isValidTelefone('(11) 99123-4567')).toBe(true);
    expect(isValidTelefone('1132145678')).toBe(true);
    expect(isValidTelefone('11999')).toBe(false);
    expect(isValidTelefone('119999999999')).toBe(false);

    expect(formatTelefone('11991234567')).toBe('(11) 99123-4567');
    expect(formatTelefone('1132145678')).toBe('(11) 3214-5678');
    expect(formatTelefone(' 999 ')).toBe('999');
  });

  it('validates birth dates rejecting invalid formats, calendar overflows, pre-1900, and future dates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 28, 12, 0, 0));

    expect(isValidDataNascimento('1994-05-18')).toBe(true);
    expect(isValidDataNascimento('2026-11-28')).toBe(true);

    expect(isValidDataNascimento('18/05/1994')).toBe(false);
    expect(isValidDataNascimento('1899-12-31')).toBe(false);
    expect(isValidDataNascimento('2026-02-30')).toBe(false);
    expect(isValidDataNascimento('2026-11-29')).toBe(false);
  });

  it('formats ISO date-only strings to DD/MM/YYYY and calculates age accurately before and after birthday', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 18, 10, 0, 0)); // 18/05/2026

    expect(formatDateOnlyBr('1994-05-18')).toBe('18/05/1994');
    expect(formatDateOnlyBr(null)).toBe('-');
    expect(formatDateOnlyBr(undefined)).toBe('-');
    expect(formatDateOnlyBr('invalida')).toBe('-');

    expect(calculateAge('1994-05-18')).toBe(32); // no dia do aniversário
    expect(calculateAge('1994-05-19')).toBe(31); // 1 dia antes do aniversário
    expect(calculateAge('1994-06-01')).toBe(31); // mês seguinte
    expect(calculateAge(null)).toBeNull();
    expect(calculateAge('2099-01-01')).toBeNull();
  });
});
