import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import Handlebars from 'handlebars';
import {
  formatDate,
  formatMoment,
  formatRupiah,
} from '../common/utils/format-id';
import {
  EMAIL_TEMPLATES,
  type EmailTemplate,
  type RenderedEmail,
} from './mail.types';

const TEMPLATE_DIR = join(__dirname, 'templates');

type Render = (payload: unknown) => string;

interface CompiledTemplate {
  subject: Render;
  html: Render;
  text: Render;
}

/**
 * Turns a template name and its data into an email: a subject, an HTML body and a plain-text body
 * (a mail client that cannot show HTML falls back to the text). The templates are Handlebars files
 * in `templates/`: `<name>.subject.hbs`, `<name>.html.hbs` and `<name>.txt.hbs`.
 *
 * Every template is read and compiled when the application starts, so a missing file or a typo in
 * a template stops the start-up instead of failing the first time a customer should have got a mail.
 */
@Injectable()
export class TemplateRenderer {
  private readonly compiled = new Map<EmailTemplate, CompiledTemplate>();

  constructor() {
    // A private copy of Handlebars: the helpers below belong to emails and nothing else.
    const handlebars = Handlebars.create();

    handlebars.registerHelper('rupiah', (amount: number) =>
      formatRupiah(amount),
    );
    handlebars.registerHelper('date', (date: string) => formatDate(date));
    handlebars.registerHelper('moment', (instant: string) =>
      formatMoment(new Date(instant)),
    );
    handlebars.registerHelper('eq', (a: unknown, b: unknown) => a === b);
    handlebars.registerPartial(
      'layout',
      read(join('partials', 'layout.html.hbs')),
    );

    // `strict` makes a template that names a field the data does not have an error, not a silent blank.
    // HTML is escaped by default, so a name like "<script>" is shown as text. The subject and the
    // plain-text body are not HTML, so escaping would only turn "&" into "&amp;" there.
    const html = { strict: true };
    const plain = { strict: true, noEscape: true };
    for (const name of EMAIL_TEMPLATES) {
      this.compiled.set(name, {
        subject: handlebars.compile<unknown>(
          read(`${name}.subject.hbs`),
          plain,
        ),
        html: handlebars.compile<unknown>(read(`${name}.html.hbs`), html),
        text: handlebars.compile<unknown>(read(`${name}.txt.hbs`), plain),
      });
    }
  }

  /** @throws when the template is unknown or the data lacks a field it names. */
  render(template: string, payload: unknown): RenderedEmail {
    const compiled = this.compiled.get(template as EmailTemplate);
    if (!compiled) throw new Error(`Unknown email template "${template}"`);
    return {
      // A subject is one line, whatever the data holds.
      subject: compiled.subject(payload).replace(/\s+/g, ' ').trim(),
      html: compiled.html(payload),
      text: compiled.text(payload),
    };
  }
}

function read(file: string): string {
  return readFileSync(join(TEMPLATE_DIR, file), 'utf8');
}
