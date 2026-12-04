import type { Profile } from '../lib/types';

export default function Avatar({ profile, size = 24 }: { profile?: Profile; size?: number }) {
  if (!profile) return null;
  const initials = profile.display_name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      className="avatar"
      title={profile.display_name}
      style={{ background: profile.color, width: size, height: size, fontSize: size * 0.42 }}
    >
      {initials}
    </span>
  );
}
