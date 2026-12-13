import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { ActionForm } from '@/components/forms/action-form';
import { Avatar } from '@/components/layout/avatar';
import { PageHeader, Section } from '@/components/layout/page-header';
import { getServiceCtx, listLinks, listMembers, requireMember } from '@/features/members';
import {
  createInviteAction,
  createResetLinkAction,
  revokeLinkAction,
  setActiveAction,
  setRoleAction,
} from '@/features/members/actions';

export const metadata: Metadata = { title: 'Members' };
export const dynamic = 'force-dynamic';

const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

export default async function MembersPage() {
  const { actor, user } = await requireMember();
  const isAdmin = actor.role === 'admin';
  const ctx = await getServiceCtx();
  const [members, links] = await Promise.all([
    listMembers(ctx),
    isAdmin ? listLinks(ctx) : Promise.resolve([]),
  ]);
  const activeCount = members.filter((m) => m.active).length;

  return (
    <div className="space-y-10">
      <PageHeader
        title="Members"
        description={`${activeCount} active member${activeCount === 1 ? '' : 's'}`}
      />

      <section aria-labelledby="band-members">
        <h2 id="band-members" className="sr-only">
          Band members
        </h2>
        <ul className="divide-y divide-border border-y border-border">
          {members.map((m) => (
            <li key={m.userId} className={m.active ? undefined : 'opacity-70'}>
              <div className="flex items-center gap-3 py-3">
                <Avatar name={m.name} avatar={m.avatar} className="size-9" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {m.name}
                    {m.userId === user.id && (
                      <span className="ml-2 text-sm font-normal text-muted-foreground">You</span>
                    )}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {[
                      m.instruments,
                      m.role === 'admin' ? 'Admin' : 'Member',
                      !m.active && 'Deactivated',
                      `Joined ${dateFormat.format(m.joinedAt)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {m.bio && <p className="mt-1 text-sm whitespace-pre-line">{m.bio}</p>}
                  {/* What the member signs in with: the service gives these to admins only. */}
                  {m.loginId && (
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {['Login ID ' + m.loginId, m.email].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              </div>
              {isAdmin && (
                <details className="group pb-1 pl-12">
                  <summary className="-mt-2 inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:min-h-9">
                    <ChevronRight
                      aria-hidden
                      className="size-4 transition-transform group-open:rotate-90"
                    />
                    Manage<span className="sr-only"> {m.name}</span>
                  </summary>
                  <div className="flex flex-wrap items-start gap-2 pt-1 pb-3">
                    {m.active && (
                      <ActionForm
                        inline
                        variant="outline"
                        action={createResetLinkAction}
                        hidden={{ userId: m.userId }}
                        submitLabel="Password reset link"
                      />
                    )}
                    <ActionForm
                      inline
                      variant="outline"
                      action={setRoleAction}
                      hidden={{ userId: m.userId, role: m.role === 'admin' ? 'member' : 'admin' }}
                      submitLabel={m.role === 'admin' ? 'Make member' : 'Make admin'}
                    />
                    {m.active ? (
                      <ActionForm
                        inline
                        variant="danger"
                        action={setActiveAction}
                        hidden={{ userId: m.userId, active: 'false' }}
                        submitLabel="Deactivate"
                        confirm={{
                          message: `Deactivate ${m.name}? They are signed out and lose access.`,
                          label: 'Deactivate',
                        }}
                      />
                    ) : (
                      <ActionForm
                        inline
                        variant="outline"
                        action={setActiveAction}
                        hidden={{ userId: m.userId, active: 'true' }}
                        submitLabel="Reactivate"
                      />
                    )}
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isAdmin && (
        <>
          <Section title="Invite a member" id="invite">
            <p className="mb-4 text-sm text-muted-foreground">
              Creates a single-use link, valid for 7 days. Share it yourself (for example in your
              band chat). It is shown only once.
            </p>
            <ActionForm
              className="max-w-md"
              action={createInviteAction}
              submitLabel="Create invite link"
              fields={[
                {
                  name: 'email',
                  label: 'Email',
                  type: 'email',
                  required: false,
                  hint: 'If set, the invitee must sign up with this address.',
                },
              ]}
            />
          </Section>

          <Section title="Pending links" id="pending">
            {links.length === 0 ? (
              <p className="text-sm text-muted-foreground">No pending invites or reset links.</p>
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {links.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {l.kind === 'invite'
                          ? `Invite${l.email ? ` for ${l.email}` : ''}`
                          : `Password reset for ${l.targetName ?? 'a member'}`}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Expires {dateFormat.format(l.expiresAt)}
                      </p>
                    </div>
                    <ActionForm
                      inline
                      variant="danger"
                      action={revokeLinkAction}
                      hidden={{ id: l.id }}
                      submitLabel="Revoke"
                      confirm={{ message: 'Revoke this link?', label: 'Revoke' }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
