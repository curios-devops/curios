import { Palette } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import ThemePicker from './ThemePicker';

/** Header theme button: opens the theme cards (the same picker as Settings). */
export default function ThemeToggle() {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		function handleClickOutside(event: MouseEvent) {
			if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
		}
		document.addEventListener('mousedown', handleClickOutside);
		return () => document.removeEventListener('mousedown', handleClickOutside);
	}, []);

	return (
		<div className="relative" ref={ref}>
			<button
				type="button"
				onClick={() => setOpen(!open)}
				className="flex items-center justify-center w-7 h-7 rounded-lg focus:outline-none relative group text-[var(--ui-text-primary)] hover:text-[var(--accent-primary)] transition-colors"
				style={{ boxShadow: open ? '0 0 0 2px var(--accent-primary)' : undefined }}
				aria-label={t('themeSelectorTooltip')}
				aria-expanded={open}
			>
				<Palette size={15} />
				<span className="absolute top-full mt-2 right-0 px-2 py-1 text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50 border bg-[var(--ui-bg-elevated)] text-[var(--ui-text-primary)] border-[var(--ui-border-subtle)]">
					{t('themeSelectorTooltip')}
				</span>
			</button>

			{open && (
				<div
					className="absolute right-0 top-full mt-2 rounded-xl shadow-lg z-50 p-3 animate-fade-in border w-[min(92vw,300px)]"
					style={{ backgroundColor: 'var(--ui-bg-elevated)', borderColor: 'var(--ui-border-subtle)' }}
				>
					<ThemePicker compact />
				</div>
			)}
		</div>
	);
}
