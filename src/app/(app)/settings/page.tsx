import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { ActionForm } from '@/components/forms/action-form';
import { PageHeader, Section } from '@/components/layout/page-header';
import { StatusDot } from '@/components/ui/status-dot';
import { getEnv } from '@/config/env';
import { listEvents } from '@/features/events';
import { restoreEventAction } from '@/features/events/actions';
import { listEventsInputSchema } from '@/features/events/validation';
import { getBandSettings, getServiceCtx, requireAdmin } from '@/features/members';
import { updateBandSettingsAction } from '@/features/members/actions';
import { listSongs, listSongsInputSchema } from '@/features/songs';
import { addStarterSongbookAction, restoreSongAction } from '@/features/songs/actions';
import { STARTER_SONGBOOK_NAME, STARTER_SONGS } from '@/features/songs/starter-songbook';
import { formatEventTime } from '@/lib/time/zoned';
import { buttonVariants } from '@/components/ui/button';
import { saveSearchContactAction } from '@/features/settings/actions';
import { getSearchSettings } from '@/features/settings/service';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireAdmin();
  const ctx = await getServiceCtx();
  const search = await getSearchSettings({ ...ctx, env: getEnv() });
  const fromEnv = search.active?.source === 'env';
  const [band, archivedSongs, archivedEvents] = await Promise.all([
    getBandSettings(ctx),
    listSongs(ctx, listSongsInputSchema.parse({ archivedOnly: '1', sort: 'title', pageSize: 100 })),
    listEvents(ctx, listEventsInputSchema.parse({ archivedOnly: '1', pageSize: 100 })),
  ]);
  const searchOn = search.provider !== 'none' && Boolean(search.active);

  return (
    <div className="space-y-10">
      <PageHeader title="Settings" description="Only admins see this page." />

      <Section title="Band" id="band">
        <ActionForm
          className="max-w-md"
          action={updateBandSettingsAction}
          submitLabel="Save"
          pendingLabel="Saving…"
          fields={[
            { name: 'name', label: 'Band name', defaultValue: band.name },
            {
              name: 'timeZone',
              label: 'Time zone',
              defaultValue: band.timeZone,
              hint: 'IANA name, for example Europe/Berlin or Asia/Kolkata. Changing it changes how event times are shown and read from now on; stored times do not move.',
            },
            {
              name: 'memberLimit',
              label: 'Member limit',
              defaultValue: String(band.memberLimit),
              hint: `From 1 to 20. ${band.activeMembers} active member${band.activeMembers === 1 ? '' : 's'} and ${band.pendingInvites} open invitation${band.pendingInvites === 1 ? '' : 's'} count towards it.`,
            },
          ]}
        />
      </Section>

      <Section
        title="Online song search"
        id="online-search"
        aside={<StatusDot tone={searchOn ? 'ok' : 'neutral'}>{searchOn ? 'On' : 'Off'}</StatusDot>}
      >
        <p className="mb-4 text-sm text-muted-foreground">
          Members can look songs up on MusicBrainz while adding them. MusicBrainz asks every program
          that uses it to identify itself with a way to reach whoever runs it: a web address or an
          email address. Only this contact and the words typed in the search go out; no member or
          band data does.
        </p>

        {search.provider === 'none' ? (
          <p className="rounded-lg bg-muted px-4 py-3 text-sm">
            Online search is switched off by the server setting <code>MUSIC_SEARCH_PROVIDER</code>.
          </p>
        ) : fromEnv ? (
          <p className="rounded-lg bg-muted px-4 py-3 text-sm">
            Online search is on. The contact is set by the server setting{' '}
            <code>MUSICBRAINZ_CONTACT</code> ({search.active?.contact}). Change it there.
          </p>
        ) : (
          <ActionForm
            className="max-w-md"
            action={saveSearchContactAction}
            submitLabel="Save"
            pendingLabel="Saving…"
            fields={[
              {
                name: 'contact',
                label: 'Contact (web address or email)',
                defaultValue: search.stored ?? '',
                required: false,
                hint: search.active
                  ? 'Online search is on, using this contact. Leave empty and save to turn it off.'
                  : 'Online search is off until you add a contact: a web address starting with https:// or an email address. Members can still add songs by hand.',
              },
            ]}
          />
        )}
      </Section>

      <Section title="Starter songbook" id="starter-songbook">
        <p className="mb-4 text-sm text-muted-foreground">
          Fill the Songbook in one step with the {STARTER_SONGBOOK_NAME}: {STARTER_SONGS.length}{' '}
          songs, most with a chords link. Songs your band already has are skipped, so pressing this
          twice adds nothing twice. Songs cannot be deleted afterwards, only archived.
        </p>
        <ActionForm
          inline
          variant="outline"
          action={addStarterSongbookAction}
          submitLabel="Add the starter songs"
          pendingLabel="Adding…"
          confirm={{
            message: `Add up to ${STARTER_SONGS.length} songs to the Songbook?`,
            label: 'Add songs',
          }}
        />
      </Section>

      <Section title="Archived songs and events" id="archived">
        {archivedSongs.items.length === 0 && archivedEvents.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing is archived. Archived items keep their history and can be restored here.
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {archivedSongs.items.map((song) => (
              <li key={song.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{song.title}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    Song{song.artist ? ` · ${song.artist}` : ''}
                  </span>
                </span>
                <ActionForm
                  inline
                  variant="outline"
                  action={restoreSongAction}
                  hidden={{ id: song.id }}
                  submitLabel="Restore"
                  pendingLabel="…"
                />
              </li>
            ))}
            {archivedEvents.items.map((event) => (
              <li key={event.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{event.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    Event · {formatEventTime(event.startsAt, band.timeZone)}
                  </span>
                </span>
                <ActionForm
                  inline
                  variant="outline"
                  action={restoreEventAction}
                  hidden={{ id: event.id }}
                  submitLabel="Restore"
                  pendingLabel="…"
                />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Export" id="export">
        <p className="mb-4 text-sm text-muted-foreground">
          Download your data as a backup. The JSON file holds songs, chord sheets, events, setlists,
          performances, votes, the member list (names, emails and roles) and every member’s personal
          playlists, so keep it private. It never contains passwords or sign-in links. The CSV files
          open in a spreadsheet. Do this monthly and before upgrades.
        </p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/export/json" download className={buttonVariants()}>
            <Download aria-hidden className="size-4" />
            Everything (JSON)
          </a>
          <a
            href="/api/export/csv?kind=songs"
            download
            className={buttonVariants({ variant: 'outline' })}
          >
            Songbook (CSV)
          </a>
          <a
            href="/api/export/csv?kind=performances"
            download
            className={buttonVariants({ variant: 'outline' })}
          >
            Performances (CSV)
          </a>
        </div>
      </Section>
    </div>
  );
}
