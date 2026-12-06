import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { AnalyzedPly, GameAnalysisRecord } from '../../models/game-analysis.models';
import type { PgnLibraryGame, PgnLibraryItem } from '../../models/library.models';
import { GameAnalysisService } from '../../services/game-analysis.service';
import { LibraryService } from '../../services/library.service';
import { StockfishService } from '../../services/stockfish.service';
import { pgnParser } from '../../utils/pgn-parser';
import { TrainingBoardComponent } from '../training-board/training-board';
import { AppBottomSheetComponent } from '../ui/app-bottom-sheet/app-bottom-sheet';
import { EvalGraphComponent } from './eval-graph';

@Component({
  selector:'app-game-review', imports:[FormsModule, RouterLink, TrainingBoardComponent, AppBottomSheetComponent, EvalGraphComponent],
  changeDetection: ChangeDetectionStrategy.OnPush, styleUrl:'../training-board/training-page.scss', template:`
    <main id="main-content"><h1>Analisi partita</h1>
      @if (game(); as game) {
        <p>{{ game.white }} · {{ game.black }} {{ game.event }}</p>
        <div class="actions"><label>Profondità <select [(ngModel)]="depth" [disabled]="running()"><option [ngValue]="12">Rapida · 12</option><option [ngValue]="16">Accurata · 16</option></select></label>
          @if (running()) { <button class="ui-btn" (click)="stop()">Stop</button> }
          @else { <button class="ui-btn ink" [disabled]="!game.uciMoves.length" (click)="start()">Analizza partita</button> }
        </div>
        <progress [value]="plies().length" [max]="game.uciMoves.length || 1"></progress>
        <p>Analisi mossa {{ plies().length }} / {{ game.uciMoves.length }}</p>
        @if (report(); as r) { <p>Accuratezza · Bianco {{ r.whiteAccuracy }}% · Nero {{ r.blackAccuracy }}%</p>
          <p>{{ counts() }}</p> }
        @if (plies().length) {
          <app-eval-graph [plies]="plies()" [selected]="selected()" (select)="selected.set($event)"/>
          <app-training-board [fen]="plies()[selected()].fenBefore" [suggestion]="plies()[selected()].bestUci"/>
          <p>{{ plies()[selected()].playedSan }} · Migliore {{ plies()[selected()].bestSan }}</p>
          <div class="actions">@for (p of plies(); track p.ply) {
            <button class="ui-btn" [attr.aria-pressed]="selected() === p.ply-1" (click)="selected.set(p.ply-1)">{{ p.ply }} · {{ p.playedSan }}{{ badges[p.classification] }} · {{ p.cpLoss }} cp</button>
          }</div>
        }
        @if (report()) { <button class="ui-btn accent" (click)="sheet.set(true)">Crea collezione puzzle dai tuoi errori</button> }
        @if (created(); as item) {
          <div class="actions"><a class="ui-btn ink" routerLink="/analysis" [queryParams]="{resumeWoodpecker:1,pgnId:item.id,puzzleIndex:firstGenerated}">Allena ora · Woodpecker</a>
          <a class="ui-btn" routerLink="/library" [queryParams]="{libraryItem:item.id}">Apri collezione puzzle</a></div>
        }
      }
      <p role="status">{{ status() }}</p><a class="ui-btn" routerLink="/library">Torna alla libreria</a>
      <app-bottom-sheet [open]="sheet()" title="Crea puzzle dagli errori" (closed)="sheet.set(false)">
        <label>Colore <select [(ngModel)]="color"><option value="both">Entrambi</option><option value="w">Bianco</option><option value="b">Nero</option></select></label>
        <label>Soglia <select [(ngModel)]="threshold"><option [ngValue]="200">Blunder ≥ 200 cp</option><option [ngValue]="100">Errori ≥ 100 cp</option></select></label>
        <p>{{ previewCount() }} momenti critici</p>
        <label>Destinazione <select [(ngModel)]="target"><option value="">Nuova collezione</option>
          @for (i of library.items(); track i.id) { @if (i.mode === 'puzzle') { <option [value]="i.id">{{ i.name }}</option> } }
        </select></label>
        @if (!target) { <label>Nome <input [(ngModel)]="name" maxlength="100"></label> }
        <button class="ui-btn accent" [disabled]="saving() || !previewCount() || (!name.trim() && !target)" (click)="save()">Salva collezione</button>
      </app-bottom-sheet>
    </main>`
})
export class GameReviewComponent implements OnInit, OnDestroy {
  readonly library = inject(LibraryService);
  private readonly analysis = inject(GameAnalysisService);
  private readonly engine = inject(StockfishService);
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  private readonly key = this.params.get('itemId') + ':' + this.params.get('gameIndex');
  readonly game = signal<PgnLibraryGame | null>(null);
  readonly plies = signal<AnalyzedPly[]>([]);
  readonly report = signal<GameAnalysisRecord | null>(null);
  readonly selected = signal(0);
  readonly badges = {best:'!',good:'',inaccuracy:'?!',mistake:'?',blunder:'??'};
  readonly counts = computed(() => ['blunder','mistake','inaccuracy'].map((c,i) =>
    ['Blunder','Errori','Imprecisioni'][i] + ' ' + this.plies().filter(p => p.classification === c).length).join(' · '));
  readonly running = signal(false);
  readonly sheet = signal(false);
  readonly saving = signal(false);
  readonly created = signal<PgnLibraryItem | null>(null);
  readonly status = signal('Caricamento…');
  depth = 12; color = 'both'; threshold = 200; target = ''; name = 'I miei errori'; firstGenerated = 0;
  private controller?: AbortController;

  async ngOnInit() {
    await this.library.load();
    const item = this.library.all().find(i => i.id === this.params.get('itemId'));
    const index = Number(this.params.get('gameIndex'));
    const game = item?.games[index] ?? (history.state?.reviewPgn ? pgnParser.parsePgnGames(history.state.reviewPgn,'import')[index] : null);
    this.game.set(game ?? null);
    this.status.set(game ? '' : 'Partita non trovata.');
    if (game) {
      const cached = await this.analysis.cached(this.key);
      if (cached?.plies.length === game.uciMoves.length && cached?.plies.every((p,i) =>
        p.playedUci === game.uciMoves[i] && p.fenBefore === game.positions[i].fen)) this.restore(cached);
    }
  }
  private restore(record: GameAnalysisRecord) {
    this.report.set(record); this.plies.set(record.plies); this.depth = record.depth;
    this.status.set('Analisi salvata sul dispositivo.');
  }
  async start() {
    const game = this.game();
    if (!game || this.running()) return;
    if ((this.report()?.depth ?? 0) >= this.depth) { this.status.set('Analisi già disponibile.'); return; }
    this.controller = new AbortController();
    this.running.set(true); this.report.set(null); this.selected.set(0); this.plies.set([]); this.status.set('');
    try {
      const record = await this.analysis.analyze(this.key,game,this.depth,p => this.plies.update(rows => [...rows,p]),this.controller.signal);
      if (record) this.restore(record);
      else this.status.set('Analisi interrotta. Puoi riavviarla.');
    } catch { this.status.set('Impossibile completare o salvare l’analisi.'); }
    finally { this.running.set(false); }
  }
  stop() { this.controller?.abort(); }
  previewCount() { return this.report()?.plies.filter(p => p.cpLoss >= this.threshold && (this.color === 'both' || p.fenBefore.split(' ')[1] === this.color)).length ?? 0; }
  async save() {
    const record = this.report(), game = this.game();
    if (!record || !game || this.saving()) return;
    this.saving.set(true);
    try {
      const games = this.analysis.extractPuzzlesPgn(record,this,game);
      this.firstGenerated = this.library.items().find(i => i.id === this.target)?.games.length ?? 0;
      const item = this.target ? await this.library.appendGames(this.target,games) :
        await this.library.createGeneratedCollection(this.name.trim(), games, 'puzzle');
      this.created.set(item); this.sheet.set(false);
    } catch (e) { this.status.set(e instanceof Error ? e.message : 'Salvataggio non riuscito.'); this.sheet.set(false); }
    finally { this.saving.set(false); }
  }
  ngOnDestroy() { this.stop(); this.engine.destroy(); }
}
