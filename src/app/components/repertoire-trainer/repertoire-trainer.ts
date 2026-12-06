import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LibraryService } from '../../services/library.service';
import { RepertoireService, type Chapter, type DrillMode } from '../../services/repertoire.service';
import { arrow } from '../../utils/training-chess';
import type { PgnMoveNode } from '../../utils/pgn-tree-parser';
import type { BoardMove } from '../chess-board/chess-board';
import { TrainingBoardComponent } from '../training-board/training-board';

@Component({
  selector:'app-repertoire-trainer', imports:[RouterLink, TrainingBoardComponent], providers:[RepertoireService],
  changeDetection: ChangeDetectionStrategy.OnPush, styleUrl:'../training-board/training-page.scss', template:`
    <main id="main-content"><h1>{{ title() }}</h1><p role="status">{{ message() }}</p>
      @if (node(); as n) {
        <p>{{ chapter()?.title }} · {{ path().join(' ') }}</p>
        <app-training-board [fen]="n.fen" [orientation]="color() === 'w' ? 'white' : 'black'" [enabled]="!busy() && !completed()"
          [suggestion]="guided() ? n.children[0]?.uci : undefined" [hintSquare]="hint() ? (arrow(n.children[0]?.uci)?.from ?? null) : null" (moved)="play($event)"/>
        @if (guided()) { <p>{{ n.children[0]?.comment }}</p> }
        <p>{{ comment() }}</p>
        <div class="actions">
          @if (!completed()) { <button class="ui-btn" (click)="hint.set(true)">Suggerimento</button> }
          @else { <button class="ui-btn ink" (click)="start(mode)">Prossima posizione</button> }
          <button class="ui-btn subtle" [disabled]="busy()" (click)="node.set(null)">Capitoli</button>
        </div>
      } @else if (chapters().length) {
        <label>Colore del repertorio <select [value]="color()" (change)="color.set($any($event.target).value)"><option value="w">Bianco</option><option value="b">Nero</option></select></label>
        <p>Copertura {{ coverage().seen }} / {{ coverage().total }} · Accuratezza {{ coverage().accuracy }}% · In scadenza {{ coverage().due }}</p>
        @for (c of chapters(); track c; let i = $index) {
          <section class="ui-card"><button class="ui-btn" [attr.aria-pressed]="chapter() === c" (click)="chapter.set(c)">{{ c.title }}</button>
            <progress [attr.aria-label]="'Padronanza ' + c.title" [value]="metrics(c.positions).seen" [max]="metrics(c.positions).total || 1"></progress>
          </section>
        }
        <div class="actions"><button class="ui-btn ink" (click)="start('learn')">Impara nuove linee</button>
          <button class="ui-btn" (click)="start('review')">Ripassa scadenze</button></div>
      }
      <a class="ui-btn" routerLink="/library">Torna alla libreria</a></main>`
})
export class RepertoireTrainerComponent implements OnInit {
  readonly arrow = arrow;
  private library = inject(LibraryService);
  private service = inject(RepertoireService);
  private route = inject(ActivatedRoute);
  readonly title = signal('Repertorio aperture');
  readonly chapters = signal<Chapter[]>([]);
  readonly chapter = signal<Chapter | null>(null);
  readonly color = signal<'w'|'b'>('w');
  readonly node = signal<PgnMoveNode | null>(null);
  readonly guided = signal(false);
  readonly hint = signal(false);
  readonly busy = signal(false);
  readonly completed = signal(false);
  readonly path = signal<string[]>([]);
  readonly comment = signal('');
  readonly message = signal('Caricamento…');
  readonly coverage = computed(() => this.metrics(this.chapters().flatMap(c => c.positions)));
  mode: DrillMode = 'learn';
  private demonstrated?: PgnMoveNode;

  async ngOnInit() {
    try {
      await this.library.load();
      const item = this.library.all().find(i => i.id === this.route.snapshot.paramMap.get('itemId'));
      if (!item) throw Error('Collezione non trovata.');
      this.title.set(item.name);
      const chapters = await this.service.load(item);
      this.chapters.set(chapters); this.chapter.set(chapters[0]); this.message.set('');
    } catch (e) { this.message.set(e instanceof Error ? e.message : 'Impossibile leggere il repertorio.'); }
  }
  metrics(nodes: PgnMoveNode[]) {
    const unique = new Map(nodes.filter(n => n.fen.split(' ')[1] === this.color()).map(n => [this.service.key(n), n]));
    const stats = [...unique.values()].flatMap(n => this.service.stats(n) ?? []);
    const attempts = stats.reduce((sum,s) => sum+s.attempts,0);
    const errors = stats.reduce((sum,s) => sum+s.wrongCount,0);
    return {seen:stats.length,total:unique.size,accuracy: attempts ? Math.round(100*(attempts-errors)/attempts) : 0,
      due:stats.filter(s => s.dueAt <= Date.now()).length};
  }
  start(mode: DrillMode) {
    const chapter = this.chapter();
    if (!chapter) return;
    this.mode = mode;
    const node = this.service.candidates(chapter,mode,this.color())[0];
    this.comment.set(''); this.path.set([]);
    if (!node) { this.node.set(null); this.message.set('Nessuna posizione disponibile in questo capitolo.'); return; }
    this.ask(node);
  }
  private ask(node: PgnMoveNode) {
    this.node.set(node); this.hint.set(false); this.completed.set(false); this.demonstrated = undefined;
    this.guided.set(this.mode === 'learn' && !this.service.stats(node));
    this.message.set(this.guided() ? 'Segui la freccia.' : 'Gioca una mossa del repertorio.');
  }
  async play(move: BoardMove) {
    const node = this.node();
    if (!node || this.busy() || this.completed()) return;
    const child = this.service.continuation(node, move.from + move.to + (move.promotion ?? ''));
    // Rebuild destinations after every attempt, including a guided repetition on the same FEN.
    this.busy.set(true);
    try {
      if (!child) {
        await this.service.record(node,false);
        this.hint.set(false); this.message.set('Mossa fuori repertorio. Riprova.'); return;
      }
      if (this.guided()) {
        this.demonstrated = child; this.guided.set(false); this.hint.set(false);
        this.comment.set(child.comment ?? ''); this.message.set('Ripeti la mossa senza aiuti.'); return;
      }
      await this.service.record(node,true);
      this.comment.set(child.comment ?? '');
      this.path.update(p => [...p,child.san]);
      const reply = this.service.reply(child,this.mode,this.color());
      if (reply) {
        this.path.update(p => [...p,reply.san]);
        if (this.service.eligible(reply,this.mode,this.color())) { this.ask(reply); return; }
      }
      this.node.set(reply ?? child); this.completed.set(true);
      this.message.set(this.demonstrated && child !== this.demonstrated ? 'Alternativa valida.' : 'Linea completata.');
    } catch { this.message.set('Impossibile salvare il progresso.'); }
    finally { this.busy.set(false); }
  }
}
