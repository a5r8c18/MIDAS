import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * Spinner de carga compartido.
 * Uso: <app-loading message="Cargando cuentas..." color="emerald" />
 */
@Component({
  selector: 'app-loading',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './loading.component.html',
})
export class LoadingComponent {
  @Input() message = 'Cargando...';
  /** Colores con clases literales para que Tailwind las genere. */
  @Input() color: 'blue' | 'emerald' | 'orange' | 'teal' | 'slate' | 'purple' | 'amber' = 'blue';

  get spinnerClass(): string {
    const map: Record<string, string> = {
      blue: 'text-blue-500',
      emerald: 'text-emerald-500',
      orange: 'text-orange-500',
      teal: 'text-teal-500',
      slate: 'text-slate-500',
      purple: 'text-purple-500',
      amber: 'text-amber-500',
    };
    return map[this.color] ?? map['blue'];
  }
}