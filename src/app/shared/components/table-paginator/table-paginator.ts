import { Component, computed, input, model } from '@angular/core';
import { Tooltip } from '@openng/optimus-ui/tooltip';

export type PaginationToken =
  | { type: 'page'; value: number }
  | { type: 'ellipsis'; id: 'left' | 'right' };

let nextPaginatorId = 0;

export function buildPaginationTokens(currentPage: number, totalPages: number): PaginationToken[] {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safeCurrent = Math.min(Math.max(1, Math.floor(currentPage)), safeTotal);

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => ({
      type: 'page',
      value: i + 1,
    }));
  }

  if (safeCurrent <= 4) {
    return [
      { type: 'page', value: 1 },
      { type: 'page', value: 2 },
      { type: 'page', value: 3 },
      { type: 'page', value: 4 },
      { type: 'page', value: 5 },
      { type: 'ellipsis', id: 'right' },
      { type: 'page', value: safeTotal },
    ];
  }

  if (safeCurrent >= safeTotal - 3) {
    return [
      { type: 'page', value: 1 },
      { type: 'ellipsis', id: 'left' },
      { type: 'page', value: safeTotal - 4 },
      { type: 'page', value: safeTotal - 3 },
      { type: 'page', value: safeTotal - 2 },
      { type: 'page', value: safeTotal - 1 },
      { type: 'page', value: safeTotal },
    ];
  }

  return [
    { type: 'page', value: 1 },
    { type: 'ellipsis', id: 'left' },
    { type: 'page', value: safeCurrent - 1 },
    { type: 'page', value: safeCurrent },
    { type: 'page', value: safeCurrent + 1 },
    { type: 'ellipsis', id: 'right' },
    { type: 'page', value: safeTotal },
  ];
}

export function paginateItems<T>(items: readonly T[], page: number, pageSize: number): T[] {
  if (items.length === 0) return [];
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const safePage = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const start = (safePage - 1) * safeSize;

  return items.slice(start, start + safeSize);
}

@Component({
  selector: 'app-table-paginator',
  templateUrl: './table-paginator.html',
  styleUrl: './table-paginator.scss',
  imports: [Tooltip],
})
export class TablePaginator {
  readonly totalItems = input.required<number>();
  readonly page = model<number>(1);
  readonly pageSize = model<number>(10);
  readonly pageSizeOptions = input<readonly number[]>([5, 10, 20]);
  readonly itemLabel = input<string>('registros');

  protected readonly pageSizeSelectId = `table-paginator-size-${++nextPaginatorId}`;

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.totalItems() / Math.max(1, this.pageSize()))),
  );

  protected readonly safePage = computed(() =>
    Math.min(Math.max(1, this.page()), this.totalPages()),
  );

  protected readonly rangeStart = computed(() =>
    this.totalItems() === 0 ? 0 : (this.safePage() - 1) * this.pageSize() + 1,
  );

  protected readonly rangeEnd = computed(() =>
    Math.min(this.totalItems(), this.safePage() * this.pageSize()),
  );

  protected readonly tokens = computed(() =>
    buildPaginationTokens(this.safePage(), this.totalPages()),
  );

  protected readonly canPrevious = computed(() => this.safePage() > 1);
  protected readonly canNext = computed(() => this.safePage() < this.totalPages());

  protected goToPage(target: number): void {
    const clamped = Math.min(Math.max(1, target), this.totalPages());
    if (clamped !== this.page()) {
      this.page.set(clamped);
    }
  }

  protected goFirst(): void {
    this.goToPage(1);
  }

  protected goPrevious(): void {
    this.goToPage(this.safePage() - 1);
  }

  protected goNext(): void {
    this.goToPage(this.safePage() + 1);
  }

  protected goLast(): void {
    this.goToPage(this.totalPages());
  }

  protected onPageSizeChange(event: Event): void {
    const parsed = Number((event.target as HTMLSelectElement).value);
    if (!Number.isFinite(parsed) || parsed <= 0) return;

    this.pageSize.set(parsed);
    this.page.set(1);
  }
}
