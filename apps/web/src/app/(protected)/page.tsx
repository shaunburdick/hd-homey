import { headers } from 'next/headers';
import Image from 'next/image';
import Link from 'next/link';
import { and, asc, eq, isNull } from 'drizzle-orm';
import styles from './page.module.css';
import hdHomey from '@public/hd-homey.webp';
import { auth } from '@/lib/auth/auth';
import type { Session } from '@/lib/auth/types';
import { getDb } from '@/lib/database/db';
import { channels, tuners, user, userChannelPreferences } from '@/lib/database/schema';
import { PageContainer } from '@/components/layouts';
import { DeferredGuideLines } from '@/components/GuideLines';
import { AuthRoles } from '@/lib/auth-roles';

/** Size in pixels for the hero logo on the home dashboard */
const HERO_IMAGE_SIZE_PX = 80;

/** Maximum number of favorite channels shown on the home page */
const FAVORITES_PREVIEW_LIMIT = 4;

interface FavoriteChannel {
    channelId: number;
    tunerId: number;
    guideNumber: string;
    guideName: string;
    hd: number;
    tunerName: string;
}

/** Fetches dashboard stats: tuner count, channel count, user count */
async function getDashboardStats() {
    const db = await getDb();
    const [tunerRows, channelRows, userRows] = await Promise.all([
        db.select().from(tuners).where(isNull(tuners.deleted_at)),
        db.select().from(channels).where(isNull(channels.deleted_at)),
        db.select().from(user).where(isNull(user.deletedAt)),
    ]);
    return {
        tunerCount: tunerRows.length,
        channelCount: channelRows.length,
        userCount: userRows.length,
    };
}

/** Fetches the signed-in user's favorite channels, sorted numerically by guide number */
async function getFavoriteChannels(userId: string | undefined): Promise<FavoriteChannel[]> {
    if (!userId) {
        return [];
    }
    const db = await getDb();
    const rows = await db
        .select({
            channelId: channels.id,
            tunerId: channels.fk_tuner,
            guideNumber: channels.guideNumber,
            guideName: channels.guideName,
            hd: channels.hd,
            tunerName: tuners.name,
        })
        .from(userChannelPreferences)
        .innerJoin(channels, eq(userChannelPreferences.channelId, channels.id))
        .innerJoin(tuners, eq(channels.fk_tuner, tuners.id))
        .where(
            and(
                eq(userChannelPreferences.userId, userId),
                eq(userChannelPreferences.isFavorite, true),
                eq(userChannelPreferences.isHidden, false),
                isNull(channels.deleted_at),
                isNull(tuners.deleted_at)
            )
        )
        .orderBy(asc(channels.guideNumber));
    return rows.sort(
        (channelA, channelB) =>
            Number.parseFloat(channelA.guideNumber) - Number.parseFloat(channelB.guideNumber)
    );
}

/** HD badge shown next to a favorite channel's name */
function HdBadge() {
    return (
        <span className={styles.hdBadge} aria-label="High Definition">
            ✓ HD
        </span>
    );
}

/** Renders one favorite channel as a single link to its detail page */
function FavoriteTile({ favorite }: { favorite: FavoriteChannel }) {
    return (
        <Link
            href={`/tuners/${favorite.tunerId}/channel/${favorite.channelId}`}
            aria-label={`View ${favorite.guideName} channel details`}
            className={styles.favoriteTile}
        >
            <span className={styles.favoriteGuide}>
                <span className={styles.favoriteGuideSymbol} aria-hidden="true">
                    ▶
                </span>
                {favorite.guideNumber}
            </span>
            <span className={styles.favoriteInfo}>
                <span className={styles.favoriteNameRow}>
                    <span className={styles.favoriteName}>{favorite.guideName}</span>
                    {favorite.hd === 1 && <HdBadge />}
                </span>
                <span className={styles.favoriteTuner}>{favorite.tunerName}</span>
                <DeferredGuideLines
                    guideNumber={favorite.guideNumber}
                    className={styles.favoriteGuideLines}
                />
            </span>
            <span className={styles.favoriteChevron} aria-hidden="true">
                ›
            </span>
        </Link>
    );
}

/** Renders the favorites preview, or a single hint line when there are none */
function FavoritesSection({ favorites }: { favorites: FavoriteChannel[] }) {
    if (favorites.length === 0) {
        return (
            <p className={styles.noFavorites}>
                No favorites yet.{' '}
                <Link href="/tuners" className={styles.noFavoritesLink}>
                    Star a channel on the Tuners page
                </Link>{' '}
                to see it here.
            </p>
        );
    }

    const preview = favorites.slice(0, FAVORITES_PREVIEW_LIMIT);

    return (
        <section>
            <div className={styles.favoritesHeader}>
                <h2 className={styles.favoritesHeading}>Your favorites</h2>
                <Link href="/tuners" className={styles.browseLink}>
                    Browse channels
                </Link>
            </div>
            {favorites.length > FAVORITES_PREVIEW_LIMIT && (
                <p className={styles.favoritesCount}>
                    Showing first {FAVORITES_PREVIEW_LIMIT} of {favorites.length} favorites
                </p>
            )}
            <div className={styles.favoritesGrid}>
                {preview.map((favorite) => (
                    <FavoriteTile key={favorite.channelId} favorite={favorite} />
                ))}
            </div>
        </section>
    );
}

/** Renders the combined setup bar: tuner/channel counts, plus user count for admins */
function SetupBar({
    tunerCount,
    channelCount,
    userCount,
    isAdmin,
}: {
    tunerCount: number;
    channelCount: number;
    userCount: number;
    isAdmin: boolean;
}) {
    return (
        <div className={styles.setupBar}>
            <Link href="/tuners" className={styles.setupHalf}>
                <span className={styles.setupTitle}>Browse Tuners</span>
                <span className={styles.setupMeta}>
                    {tunerCount} {tunerCount === 1 ? 'Tuner' : 'Tuners'} · {channelCount}{' '}
                    {channelCount === 1 ? 'Channel' : 'Channels'}
                </span>
            </Link>
            {isAdmin && (
                <Link href="/settings" className={styles.setupHalf}>
                    <span className={styles.setupTitle}>Settings</span>
                    <span className={styles.setupMeta}>
                        {userCount} {userCount === 1 ? 'User' : 'Users'}
                    </span>
                </Link>
            )}
        </div>
    );
}

export default async function Home() {
    const rawSession = await auth.api.getSession({
        headers: await headers()
    });
    const session = rawSession as unknown as Session | null;

    const { tunerCount, channelCount, userCount } = await getDashboardStats();
    const favorites = await getFavoriteChannels(session?.user?.id);
    const isAdmin = session?.user?.role === AuthRoles.Admin;

    return (
        <PageContainer maxWidth="xl">
            <div className="grid gap-6">
                <div className={`flex items-center flex-wrap ${styles.hero}`}>
                    <Image
                        src={hdHomey}
                        alt="HD Homey"
                        width={HERO_IMAGE_SIZE_PX}
                        height={HERO_IMAGE_SIZE_PX}
                        priority
                        className={`rounded-lg ${styles.heroImage}`}
                    />
                    <div>
                        <h1 className={`mb-2 ${styles.heroHeading}`}>
                            Welcome back, {session?.user.name}!
                        </h1>
                        <p className="text-secondary m-0 text-lg">
                            Your HDHomeRun streaming dashboard
                        </p>
                    </div>
                </div>

                <FavoritesSection favorites={favorites} />

                <SetupBar
                    tunerCount={tunerCount}
                    channelCount={channelCount}
                    userCount={userCount}
                    isAdmin={isAdmin}
                />
            </div>
        </PageContainer>
    );
}
