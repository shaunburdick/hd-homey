'use client';

import { useEffect, useState } from 'react';
import { formatGuideTime, ProgramProgress, useNowMs } from './GuideLines';
import { Card } from './Card';
import { BASE_PATH } from '@/lib/client-config';
import {
    resolveNowNext,
    type ChannelGuideDetail,
    type GuideProgram,
    type ProgramDetail,
    type ResolvedNowNext,
} from '@/lib/guide/now-next';

/** Fixed poster box: space is reserved either way so the panel never shifts (FR-010). */
const POSTER_BOX_STYLE: React.CSSProperties = {
    width: '160px',
    maxWidth: '36vw',
    aspectRatio: '2 / 3',
    flexShrink: 0,
    borderRadius: 'var(--radius-md)',
    overflow: 'hidden',
};

/** Fetches the deferred detail entry for one guide number; failures resolve to null. */
async function loadChannelGuideDetail(guideNumber: string): Promise<ChannelGuideDetail | null> {
    try {
        const response = await fetch(
            `${BASE_PATH}/api/guide/channel-detail?guideNumber=${encodeURIComponent(guideNumber)}`
        );
        if (!response.ok) {
            return null;
        }
        const body = await response.json() as { data?: ChannelGuideDetail | null };
        return body.data ?? null;
    } catch {
        return null;
    }
}

/** Designed fallback shown when no poster was supplied or the image fails to load (FR-010). */
function PosterPlaceholder({ title }: { title: string }) {
    return (
        <div
            data-testid="program-poster-placeholder"
            style={{
                ...POSTER_BOX_STYLE,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 'var(--space-4)',
                textAlign: 'center',
                backgroundImage:
                    'linear-gradient(135deg, var(--color-bg-tertiary) 0%, var(--color-accent-active) 100%)',
            }}
        >
            <span
                style={{
                    color: 'var(--color-text-primary)',
                    fontSize: 'var(--font-size-lg)',
                    fontWeight: 'var(--font-weight-bold)',
                    lineHeight: 'var(--line-height-tight)',
                    overflowWrap: 'break-word',
                }}
            >
                {title}
            </span>
        </div>
    );
}

/** Program poster with a designed fallback (SPEC-019 FR-010). */
function ProgramPoster({ title, posterUrl }: { title: string; posterUrl: string | undefined }) {
    const [imageFailed, setImageFailed] = useState(false);
    if (posterUrl === undefined || posterUrl.length === 0 || imageFailed) {
        return <PosterPlaceholder title={title} />;
    }
    return (
        <div style={POSTER_BOX_STYLE}>
            {/* Poster artwork loads outside our control; onError swaps in the placeholder (FR-010). */}
            <img
                src={posterUrl}
                alt={`Poster for ${title}`}
                onError={() => setImageFailed(true)}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
        </div>
    );
}

/** One up-next-tonight entry: title and start time. */
function TonightLine({ program }: { program: GuideProgram }) {
    return (
        <li
            style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'baseline',
                gap: 'var(--space-2)',
                color: 'var(--color-text-secondary)',
                fontSize: 'var(--font-size-sm)',
            }}
        >
            <span style={{ color: 'var(--color-text-primary)', fontWeight: 'var(--font-weight-medium)' }}>
                {program.title}
            </span>
            <span style={{ color: 'var(--color-text-tertiary)', fontSize: 'var(--font-size-xs)' }}>
                {formatGuideTime(program.start)}
            </span>
        </li>
    );
}

/** Rich on-now text block: episode, genre, times, progress, and synopsis. */
function ProgramDetailSection({
    resolved,
    richNow,
}: {
    resolved: ResolvedNowNext;
    richNow: ProgramDetail | null;
}) {
    const episodeParts = [richNow?.episodeNumber, richNow?.episodeTitle]
        .filter((part): part is string => part !== undefined && part.length > 0);
    return (
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            <h3 className="mt-0 mb-2">{resolved.now.title}</h3>
            {episodeParts.length > 0 && (
                <p className="mt-0 mb-2 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                    {episodeParts.join(' · ')}
                </p>
            )}
            {richNow?.genres !== undefined && richNow.genres.length > 0 && (
                <p className="mt-0 mb-2 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                    {richNow.genres.join(', ')}
                </p>
            )}
            <p className="mt-0 mb-2 text-sm" style={{ color: 'var(--color-text-tertiary)' }}>
                {formatGuideTime(resolved.now.start)}–{formatGuideTime(resolved.now.stop)}
            </p>
            <ProgramProgress program={resolved.now} progress={resolved.progress} />
            {richNow?.synopsis !== undefined && (
                <p className="text-sm" style={{ marginTop: 'var(--space-3)' }}>
                    {richNow.synopsis}
                </p>
            )}
        </div>
    );
}

/** Bounded up-next-tonight list, or the next-program line when tonight is empty. */
function TonightSection({
    tonight,
    next,
}: {
    tonight: GuideProgram[];
    next: GuideProgram | null;
}) {
    if (tonight.length > 0) {
        return (
            <div style={{ marginTop: 'var(--space-4)' }}>
                <h3 className="mt-0 mb-2">Up next tonight</h3>
                <ul
                    style={{
                        listStyle: 'none',
                        margin: 0,
                        padding: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 'var(--space-1)',
                    }}
                >
                    {tonight.map((program) => (
                        <TonightLine key={`${program.start}:${program.title}`} program={program} />
                    ))}
                </ul>
            </div>
        );
    }
    if (next === null) {
        return null;
    }
    return (
        <p className="text-sm text-secondary" style={{ marginTop: 'var(--space-3)', marginBottom: 0 }}>
            Next: {next.title} · {formatGuideTime(next.start)}
        </p>
    );
}

/**
 * Deferred rich guide panel for the web channel detail page (SPEC-019 FR-003).
 * Renders nothing until guide data arrives, and nothing when the channel has
 * no guide match or the guide fetch failed — the existing cards stay exactly
 * as they are. Progress and rollover are computed locally (FR-006).
 */
export function DeferredChannelGuidePanel({ guideNumber }: { guideNumber: string }) {
    const [detail, setDetail] = useState<ChannelGuideDetail | null>(null);
    const nowMs = useNowMs();

    useEffect(() => {
        let active = true;
        void loadChannelGuideDetail(guideNumber).then((loaded) => {
            if (active) {
                setDetail(loaded);
            }
            return loaded;
        });
        return () => {
            active = false;
        };
    }, [guideNumber]);

    if (detail === null) {
        return null;
    }
    const resolved = resolveNowNext({ now: detail.now, next: detail.next }, nowMs);
    if (resolved === null) {
        return null;
    }
    const isOriginalNow = resolved.now === detail.now;
    const richNow = isOriginalNow ? detail.now : null;
    const tonight = isOriginalNow ? detail.tonight : detail.tonight.slice(1);

    return (
        <Card style={{ marginBottom: 'var(--space-5)' }}>
            <h2 className="mt-0">On now</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-4)', alignItems: 'flex-start' }}>
                <ProgramPoster
                    key={`${resolved.now.title}:${richNow?.posterUrl ?? 'none'}`}
                    title={resolved.now.title}
                    posterUrl={richNow?.posterUrl}
                />
                <ProgramDetailSection resolved={resolved} richNow={richNow} />
            </div>
            <TonightSection tonight={tonight} next={resolved.next} />
        </Card>
    );
}
