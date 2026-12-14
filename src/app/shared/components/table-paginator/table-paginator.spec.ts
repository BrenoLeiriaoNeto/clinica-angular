import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildPaginationTokens, paginateItems, TablePaginator } from './table-paginator';

describe('TablePaginator & helpers', () => {
  describe('buildPaginationTokens', () => {
    it('lista todas as páginas sem reticências quando totalPages <= 7', () => {
      expect(buildPaginationTokens(1, 1)).toEqual([{ type: 'page', value: 1 }]);
      expect(buildPaginationTokens(3, 5)).toEqual([
        { type: 'page', value: 1 },
        { type: 'page', value: 2 },
        { type: 'page', value: 3 },
        { type: 'page', value: 4 },
        { type: 'page', value: 5 },
      ]);
      expect(buildPaginationTokens(4, 7).map((t) => (t.type === 'page' ? t.value : '…'))).toEqual([
        1, 2, 3, 4, 5, 6, 7,
      ]);
    });

    it('trunca com reticências à direita, em ambos os lados e à esquerda conforme a página atual', () => {
      const render = (cur: number, total: number) =>
        buildPaginationTokens(cur, total).map((t) => (t.type === 'page' ? t.value : `…:${t.id}`));

      expect(render(1, 12)).toEqual([1, 2, 3, 4, 5, '…:right', 12]);
      expect(render(4, 12)).toEqual([1, 2, 3, 4, 5, '…:right', 12]);
      expect(render(6, 12)).toEqual([1, '…:left', 5, 6, 7, '…:right', 12]);
      expect(render(9, 12)).toEqual([1, '…:left', 8, 9, 10, 11, 12]);
      expect(render(12, 12)).toEqual([1, '…:left', 8, 9, 10, 11, 12]);
    });
  });

  describe('paginateItems', () => {
    it('fatia o array corretamente e faz clamp quando a página excede o total', () => {
      const items = Array.from({ length: 12 }, (_, i) => i + 1);
      expect(paginateItems(items, 1, 5)).toEqual([1, 2, 3, 4, 5]);
      expect(paginateItems(items, 3, 5)).toEqual([11, 12]);
      expect(paginateItems(items, 99, 5)).toEqual([11, 12]);
      expect(paginateItems([], 1, 5)).toEqual([]);
    });
  });

  describe('TablePaginator Component', () => {
    let fixture: ComponentFixture<TablePaginator>;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [TablePaginator],
      }).compileComponents();

      fixture = TestBed.createComponent(TablePaginator);
    });

    it('oculta o paginador quando totalItems é 0', () => {
      fixture.componentRef.setInput('totalItems', 0);
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('nav')).toBeNull();
    });

    it('navega entre páginas, renderiza reticências para muitas páginas e reseta ao mudar linhas por página', () => {
      fixture.componentRef.setInput('totalItems', 60);
      fixture.componentRef.setInput('itemLabel', 'medicamentos');
      fixture.componentInstance.pageSize.set(5); // 12 páginas
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Mostrando 1–5 de 60 medicamentos');
      expect(el.querySelectorAll('.table-paginator__ellipsis').length).toBe(1);
      expect(
        el.querySelector<HTMLButtonElement>('button[aria-label="Ir para a página anterior"]')
          ?.disabled,
      ).toBe(true);

      // Vai para a página 5 -> janela central com 2 reticências
      const page5Btn = el.querySelector<HTMLButtonElement>(
        'button[aria-label="Ir para a página 5"]',
      )!;
      page5Btn.click();
      fixture.detectChanges();

      expect(fixture.componentInstance.page()).toBe(5);
      expect(el.textContent).toContain('Mostrando 21–25 de 60 medicamentos');
      expect(el.querySelectorAll('.table-paginator__ellipsis').length).toBe(2);
      expect(
        el.querySelector('button[aria-current="page"]')?.textContent?.trim(),
      ).toBe('5');

      // Próxima página -> 6
      el.querySelector<HTMLButtonElement>('button[aria-label="Ir para a próxima página"]')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.page()).toBe(6);

      // Última página -> 12, desabilita Próxima e Última
      el.querySelector<HTMLButtonElement>('button[aria-label="Ir para a última página"]')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.page()).toBe(12);
      expect(el.textContent).toContain('Mostrando 56–60 de 60 medicamentos');
      expect(
        el.querySelector<HTMLButtonElement>('button[aria-label="Ir para a próxima página"]')
          ?.disabled,
      ).toBe(true);

      // Altera linhas por página para 20 -> reseta para página 1 (3 páginas, sem reticências)
      const select = el.querySelector<HTMLSelectElement>('select')!;
      select.value = '20';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(fixture.componentInstance.pageSize()).toBe(20);
      expect(fixture.componentInstance.page()).toBe(1);
      expect(el.textContent).toContain('Mostrando 1–20 de 60 medicamentos');
      expect(el.querySelectorAll('.table-paginator__ellipsis').length).toBe(0);
    });
  });
});
