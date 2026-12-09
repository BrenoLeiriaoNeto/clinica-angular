import type { ContextPageSize, DynamicBackground, DynamicContent } from 'pdfmake/interfaces';
import {
  buildDualEntityCard,
  buildHospitalHeader,
  buildSectionBanner,
  buildSignatureAndVerificationBlock,
  createBasePdfDefinition,
  formatFilenameDate,
  formatPdfDate,
  formatPdfDateTime,
  sanitizeFilenameSegment,
} from './pdf-theme';

describe('pdf-theme helpers', () => {
  it('formata datas, data-hora e datas seguras de filename com fallbacks', () => {
    const validIso = '2026-12-05T14:30:00Z';
    const fallback = new Date('2026-12-08T12:00:00Z');

    expect(formatPdfDate(validIso)).toMatch(/^\d{2}\/\d{2}\/2026$/);
    expect(formatPdfDate(null)).toBe('—');
    expect(formatPdfDate(undefined)).toBe('—');
    expect(formatPdfDate('data-invalida')).toBe('—');

    expect(formatPdfDateTime(validIso)).toMatch(/^\d{2}\/\d{2}\/2026 \d{2}:\d{2}$/);
    expect(formatPdfDateTime(null)).toBe('—');
    expect(formatPdfDateTime('invalida')).toBe('—');

    expect(formatFilenameDate(validIso)).toMatch(/^\d{2}-\d{2}-2026$/);
    expect(formatFilenameDate('invalida', fallback)).toMatch(/^\d{2}-\d{2}-2026$/);
    expect(formatFilenameDate(null, new Date('invalid'))).toBe('sem-data');
    expect(formatFilenameDate(undefined)).toBe('sem-data');
  });

  it('higieniza segmentos de nome de arquivo removendo acentos, símbolos e vazios', () => {
    expect(sanitizeFilenameSegment('João André da Silva-Neto')).toBe('joao-andre-da-silva-neto');
    expect(sanitizeFilenameSegment('  Dr. Carlos / CRM #123!  ')).toBe('dr-carlos-crm-123');
    expect(sanitizeFilenameSegment('*** --- ***')).toBe('documento');
    expect(sanitizeFilenameSegment('')).toBe('documento');
  });

  it('monta blocos estruturais (cabeçalho, card duplo e banner de seção)', () => {
    const header = buildHospitalHeader({
      docTitle: 'LAUDO CLÍNICO',
      badgeText: 'Código L-001',
      primaryDateLabel: 'Emissão',
      primaryDateValue: '05/12/2026',
      secondaryDateLabel: 'Validade',
      secondaryDateValue: '04/01/2027',
    });
    const dual = buildDualEntityCard(
      'Paciente',
      [{ label: 'Nome', value: 'Lucas Mendes' }],
      'Médico',
      [{ label: 'CRM', value: 'CRM-SP 148.920' }],
    );
    const banner = buildSectionBanner('1. ANAMNESE');

    expect(JSON.stringify(header)).toContain('LAUDO CLÍNICO');
    expect(JSON.stringify(header)).toContain('Código L-001');
    expect(JSON.stringify(dual)).toContain('Lucas Mendes');
    expect(JSON.stringify(dual)).toContain('CRM-SP 148.920');
    expect(JSON.stringify(banner)).toContain('1. ANAMNESE');
  });

  it('escapa caracteres XML, trunca textos longos e trata ausência de CRM no carimbo SVG', () => {
    const block = buildSignatureAndVerificationBlock({
      documentCode: 'DOC-1234',
      medicoNome: 'Dr. Alexandre <"Super"> O\'Connor da Silva Vasconcelos',
      medicoCrm: null,
      medicoEspecialidade: 'Clínica & Cardiologia Preventiva Avançada',
    });

    const serialized = JSON.stringify(block);
    expect(serialized).toContain('MEDICORE-ERP|DOC-1234|Dr. Alexandre');
    expect(serialized).toContain('Registro Profissional');
    expect(serialized).toContain('&lt;&quot;Super&quot;&gt;');
    expect(serialized).toContain('&amp;');
    expect(serialized).toContain('…');
  });

  it('cria definição base com metadados, background e rodapé dinâmico paginado', () => {
    const geradoEm = new Date('2026-12-08T15:00:00Z');
    const doc = createBasePdfDefinition('Relatório Teste', ['Conteúdo'], geradoEm, 'LD-ABCD1234');

    expect(doc.info?.title).toBe('Relatório Teste');
    expect(doc.info?.author).toBe('MediCore Clínica Médica');
    expect(doc.pageSize).toBe('A4');
    expect(doc.pageOrientation).toBe('portrait');

    const bgFn = doc.background as DynamicBackground;
    const bg = bgFn(1, { width: 595, height: 842, orientation: 'portrait' } as ContextPageSize);
    expect(JSON.stringify(bg)).toContain('812');

    const footerFn = doc.footer as DynamicContent;
    const footer = footerFn(2, 5, {
      width: 595,
      height: 842,
      orientation: 'portrait',
    } as ContextPageSize);
    const footerStr = JSON.stringify(footer);
    expect(footerStr).toContain('LD-ABCD1234');
    expect(footerStr).toContain('Página 2 de 5');
  });
});
