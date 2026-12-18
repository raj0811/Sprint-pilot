'use client';

import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { DynamicIcon, iconNames, type IconName } from 'lucide-react/dynamic';

const presets = [
  { label: 'Default link', name: 'link-2' },
  { label: 'Instagram', name: 'camera' },
  { label: 'LinkedIn', name: 'briefcase-business' },
  { label: 'Facebook', name: 'users' },
  { label: 'GitHub', name: 'git-fork' },
  { label: 'YouTube', name: 'circle-play' },
  { label: 'Live site', name: 'globe' },
  { label: 'Documentation', name: 'book-open' },
] as const satisfies ReadonlyArray<{ label: string; name: IconName }>;

const knownIcons = new Set<string>(iconNames);
const normalize = (value: string) => value.trim().toLowerCase().replace(/[-_\s]/g, '');

export function ProjectLinkIcon({ name }: { name?: string }) {
  return name && knownIcons.has(name)
    ? <DynamicIcon key={name} name={name as IconName} size={15} aria-hidden="true" />
    : <Link2 size={15} aria-hidden="true" />;
}

export function ProjectLinkIconPicker({ disabled, initialIcon, color }: { disabled: boolean; initialIcon?: string; color?: string }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(initialIcon ?? 'link-2');
  const search = normalize(query);
  const suggested = search ? presets.filter(({ label, name }) =>
    normalize(label).includes(search) || normalize(name).includes(search)) : presets;
  const matches = search ? iconNames.filter((name) =>
    normalize(name).includes(search) && !suggested.some((preset) => preset.name === name)) : [];
  const options: { name: string; label: string }[] = [
    ...suggested,
    ...matches.slice(0, 30).map((name) => ({ name, label: name })),
  ];
  if (!options.some(({ name }) => name === selected)) {
    options.unshift(presets.find(({ name }) => name === selected) ?? { name: selected, label: selected });
  }

  return <div className="form-two project-link-icon-picker">
    <label>Find an icon<input type="search" placeholder="Paste a name, e.g. Rocket" maxLength={80} value={query} disabled={disabled}
      onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} onChange={(event) => {
        const value = event.target.value;
        const normalized = normalize(value);
        const match = presets.find(({ label }) => normalize(label) === normalized)?.name
          ?? iconNames.find((name) => normalize(name) === normalized);
        setQuery(value);
        if (match) setSelected(match);
      }} />
      {search && !matches.length && !suggested.length && <span className="attachment-note" role="status">No matching Lucide icons.</span>}
    </label>
    <label>Icon <span className="project-link-icon-select"><span className="project-link-glyph" style={{ color }}><ProjectLinkIcon name={selected} /></span>
      <select name="icon" value={selected} disabled={disabled} onChange={(event) => setSelected(event.target.value)}>
        {options.map(({ name, label }) => <option key={name} value={name}>{label}</option>)}
      </select>
    </span></label>
  </div>;
}
