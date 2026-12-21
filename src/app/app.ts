import { Component, HostBinding, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppTabBarComponent } from './components/ui/app-tab-bar/app-tab-bar';
import { GuidedTourComponent } from './components/ui/guided-tour/guided-tour';
import { OnboardingGuideComponent } from './components/ui/onboarding-guide/onboarding-guide';
import { I18nService } from './i18n/i18n.service';
import { NativeShellService } from './services/native-shell.service';
import { NavigationService } from './services/navigation.service';
import { SettingsService } from './services/settings.service';
import { SharedPgnService } from './services/shared-pgn.service';
import { ShellLayoutService } from './services/shell-layout.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AppTabBarComponent, OnboardingGuideComponent, GuidedTourComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  protected readonly shell = inject(ShellLayoutService);
  protected readonly i18n = inject(I18nService);

  constructor() {
    // Registers the theme effect and native integrations (back button, status bar).
    inject(SettingsService);
    inject(NavigationService);
    inject(NativeShellService).init();
    inject(SharedPgnService).init();
  }

  /** Space pages must leave free below / left of the tab bar (0 when hidden). */
  @HostBinding('style.--tabbar-space') get tabbarSpace(): string {
    return this.shell.tabBarVisible() ? 'calc(110px + var(--safe-bottom))' : '0px';
  }

  /** Height of the floating bottom bar measured from the viewport edge (safe area excluded). */
  @HostBinding('style.--tabbar-offset') get tabbarOffset(): string {
    return this.shell.tabBarVisible() ? '82px' : '0px';
  }

  @HostBinding('style.--tabbar-rail-space') get tabbarRailSpace(): string {
    return this.shell.tabBarVisible() ? 'var(--desktop-tabbar-rail-width)' : '0px';
  }
}
