import type { SerializedRankingStrategyProp } from '../types';
import type { RepositoriesCache } from './repositories-cache';

interface RankingEntry {
  mean: number;
  nb_selected: number;
  ucb: number;
  lastSelected: number;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export class RankingStrategy {
  private c = 0.01;
  private urls = new Map<string, RankingEntry>();
  private total = 0;
  private halfLifeDays = 0;

  get_half_life(): number {
    return this.halfLifeDays;
  }

  set_half_life(days: number): void {
    this.halfLifeDays = Math.max(0, days);
  }

  export(): SerializedRankingStrategyProp {
    return {
      c: this.c,
      urls: Object.fromEntries(this.urls),
      total: this.total,
      halfLifeDays: this.halfLifeDays,
    };
  }

  import(prop: SerializedRankingStrategyProp): void {
    this.c = prop.c;
    this.total = prop.total;
    this.halfLifeDays = prop.halfLifeDays ?? 0;
    const now = Date.now();
    const entries: [string, RankingEntry][] = Object.entries(prop.urls).map(([key, val]) => [
      key,
      { ...val, lastSelected: val.lastSelected ?? now },
    ]);
    this.urls = new Map(entries);
  }

  update(url: string): void {
    const now = Date.now();
    const existing = this.urls.get(url);
    if (!existing) {
      this.urls.set(url, { mean: 0.1, nb_selected: 1, ucb: 0, lastSelected: now });
    } else {
      existing.nb_selected += 1;
      existing.mean = (existing.mean * (existing.nb_selected - 1) + 0.1) / existing.nb_selected;
      existing.lastSelected = now;
    }
    this.total += 1;
    this.recalculateUcb();
  }

  is_empty(): boolean {
    return this.urls.size === 0;
  }

  get_ucb(url: string): number {
    return this.urls.get(url)?.ucb ?? 0;
  }

  get_decayed_ucb(url: string): number {
    const entry = this.urls.get(url);
    if (!entry) return 0;
    if (this.halfLifeDays <= 0) return entry.ucb;
    const daysElapsed = (Date.now() - entry.lastSelected) / MS_PER_DAY;
    return entry.ucb * Math.pow(0.5, daysElapsed / this.halfLifeDays);
  }

  get_urls(): Map<string, RankingEntry> {
    return this.urls;
  }

  clean(cache: RepositoriesCache): number {
    let cleaned = 0;
    for (const [key, data] of this.urls) {
      if (!cache.has(key)) {
        this.total -= data.nb_selected;
        this.urls.delete(key);
        cleaned++;
      }
    }
    return cleaned;
  }

  increase_weight(url: string, increment = 0.01): boolean {
    const d = this.urls.get(url);
    if (!d) return false;
    d.mean += increment;
    return true;
  }

  decrease_weight(url: string, decrement = 0.01): boolean {
    const d = this.urls.get(url);
    if (!d) return false;
    d.mean = Math.max(0, d.mean - decrement);
    return true;
  }

  remove_url(url: string): boolean {
    const d = this.urls.get(url);
    if (!d) return false;
    this.total -= d.nb_selected;
    this.urls.delete(url);
    this.recalculateUcb();
    return true;
  }

  private recalculateUcb(): void {
    for (const [, data] of this.urls) {
      data.ucb = data.mean - this.c * Math.sqrt(Math.log(this.total) / data.nb_selected);
    }
  }
}
