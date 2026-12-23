import {NgTemplateOutlet} from '@angular/common';
import {ChangeDetectionStrategy, Component, effect, inject} from '@angular/core';
import {Meta, Title} from '@angular/platform-browser';
import {Lang, LanguageService} from '../../services/language.service';
import {
  ABOUT_PARAGRAPHS,
  EDUCATION,
  EMAIL,
  EXPERIENCE,
  GITHUB_URL,
  HOSTING,
  LINKEDIN_URL,
  SKILL_GROUPS,
  UI,
} from './about.data';
import {PROJECTS} from './projects.data';

@Component({
  selector: 'app-about',
  imports: [NgTemplateOutlet],
  templateUrl: './about.html',
  styleUrl: './about.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class About {
  private readonly language = inject(LanguageService);
  readonly lang = this.language.lang;
  readonly t = this.language.t;

  readonly languages: {code: Lang; name: string}[] = [
    {code: 'en', name: 'English'},
    {code: 'vi', name: 'Tiếng Việt'},
  ];

  readonly ui = UI;
  readonly email = EMAIL;
  readonly githubUrl = GITHUB_URL;
  readonly linkedinUrl = LINKEDIN_URL;
  readonly experience = EXPERIENCE;
  readonly featuredProjects = PROJECTS.filter((project) => project.featured);
  readonly otherProjects = PROJECTS.filter((project) => !project.featured);
  readonly hosting = HOSTING;
  readonly skillGroups = SKILL_GROUPS;
  readonly aboutParagraphs = ABOUT_PARAGRAPHS;
  readonly education = EDUCATION;
  readonly currentYear = new Date().getFullYear();

  readonly navLinks = [
    {id: 'experience', label: UI.experience},
    {id: 'projects', label: UI.projects},
    {id: 'skills', label: UI.skills},
    {id: 'about', label: UI.about},
    {id: 'contact', label: UI.contact},
  ];

  constructor() {
    const title = inject(Title);
    const meta = inject(Meta);
    effect(() => {
      title.setTitle(this.t(UI.pageTitle));
      meta.updateTag({name: 'description', content: this.t(UI.pageDescription)});
    });
  }

  setLang(lang: Lang): void {
    this.language.set(lang);
  }

  /** The router owns the URL hash, so in-page links scroll and move focus by hand. */
  goTo(event: Event, id: string): void {
    event.preventDefault();
    const section = document.getElementById(id);
    section?.scrollIntoView();
    section?.focus({preventScroll: true});
  }
}
