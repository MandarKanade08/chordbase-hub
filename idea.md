BandHub — Band & Setlist Manager
I would approach this as a small shared workspace for your band, not just a song-list application.
The main objective should be to make three activities effortless:
Discover: Suggest songs, discuss them, vote, and decide what the band should learn or play.
Prepare: Build setlists for upcoming events and track rehearsal readiness.
Remember: Record what the band has played, when it was played, in which key, and how it went.
The five members should be able to use it without needing someone to maintain the data on everyone’s behalf.
There is one important product decision I would make early: a song, a band’s decision to play that song, and an actual performance of that song are three different things. Keep them as separate concepts in the data model. This will prevent the application from becoming messy as you add features.
1. Recommended user experience
I would organize the application around four primary sections.
BandHub
Proposed app layout
Home
Your band’s activity at a glance
Next event — Friday Jam
Setlist progress
8 / 12 songs
4 songs still need a decision
Songbook
All songs known or suggested by the band
Events
Upcoming and previous setlists
Suggestions
New ideas and member votes
Played history
Past performances and details
Persistent navigation: Home · Songbook · Suggestions · Events · Profile
The home page should answer four questions immediately: What are we playing next? What needs a vote? Which songs are we currently learning? What did we play recently?
I would avoid making the home page a dashboard full of charts. It should be an action-oriented landing page.
2. Core product concepts
I recommend separating the application into these concepts.
Concept
Purpose
Songbook
The single source of truth for all songs known or suggested by the band
Suggestion
A proposal to play a song, either generally or for a particular event
Vote
Each member’s preference on a suggestion
Event
A rehearsal, jam session, gig, or other performance
Setlist
An ordered collection of songs planned for an event
Play history
The actual record of songs played, including date and performance details
How these concepts interact
Songbook
Canonical song record
General suggestion
Proposed for future jams
Event suggestion
Proposed for a specific event
Voting
All five members can vote and discuss
Event Setlist
Selected songs, in playing order
Play History
Actual songs played, dates, keys and notes
An important rule: a song should exist only once in the Songbook, irrespective of how many times it is suggested or played.
For example, suppose Zoya suggests Perfect by Ed Sheeran for a Friday event. Arjun also suggests the same song for a future jam.
The system should identify that it already exists and let the members create another suggestion referencing the same song. It should not create two song records.
This will be important for accurate history and search.
3. Functional requirements document — v0.1
FR-01: User management and band membership
The application will initially support a single band with five members.
I would not introduce complex RBAC (role-based access control) at this stage.
Two roles are sufficient.
Capability
Admin
Member
View Songbook
Yes
Yes
Add songs
Yes
Yes
Edit song information
Yes
Yes
Suggest songs
Yes
Yes
Vote on suggestions
Yes
Yes
Create events
Yes
Yes
Create and edit setlists
Yes
Yes
Mark songs as played
Yes
Yes
Manage member accounts
Yes
No
Change band settings
Yes
No
Archive/restore records
Yes
No
My recommendation:
The person who creates the band becomes its first admin.
Admin can invite the other four members.
All members can collaborate equally on music-related activities.
Every record maintains created_by and updated_by where applicable.
Avoid permanent deletion of songs. Use archive instead.
This is deliberately collaborative. You don’t want the band to depend on one person to maintain the application.
FR-02: Shared Songbook
MVP — Essential
This is the central feature of the entire application.
The Songbook contains every song the band has ever considered, suggested, learned or played.
Song fields
Field
Required
Description
Song name
Yes
Name of the song
Artist
No
Original artist
Chords URL
No
Link to chords
YouTube URL
No
Performance/reference video
Spotify URL
No
Reference audio
Genre
No
Rock, pop, Bollywood, etc.
Tags
No
Acoustic, energetic, romantic, etc.
Preferred key
No
Band’s usual arrangement key
Status
Yes
Suggested, Learning, Ready, Archived
Notes
No
Arrangement instructions or other details
I would also track automatically:
Added by whom.
Date added.
Last updated.
Total number of times played.
Last played date.
Most recently played key.
The last two are derived from play history, not manually maintained song fields.
Songbook experience
The Songbook should offer:
Search by song or artist.
Filter by status and genre.
Filter by tags.
Filter by last played.
Filter by never played.
Sort by recently added, most played and least recently played.
A useful filter would be:
“Show songs we haven’t played in the last 3 months.”
Another useful one:
“Show songs that we know and are ready to perform.”
Song detail page
Perfect
Ed Sheeran · Pop
ReadyAcousticRomantic
Preferred key
G Major
Times played
4
Last played
Nov 21, 2026
Added by
Arjun
Reference links
Open Chords
Open YouTube
Playing history
November 21, 2026
Friday Jam · G Major
October 12, 2026
Private Event · A Major
September 5, 2026
Band Rehearsal · G Major
The history is particularly important. It will make your Songbook useful even after hundreds of songs and dozens of events.
FR-03: Song suggestions and voting
MVP — Essential
This needs to be a very simple experience.
I recommend a unified Suggestions section, with two categories:
General suggestions: songs that someone wants the band to consider in the future.
Event-specific suggestions: songs proposed for a particular upcoming event.
Every member can create suggestions.
Suggestion card example
General suggestion
Suggested by Arjun
Hotel California
Eagles · Classic Rock
Suggested 2 days ago
Member votes
3
Interested
1
Not interested
1 pending
Interested Not interested
Illustrative data, not live voting.
I prefer Interested / Not interested over a 1–5 rating system.
A vote should have three possible states:
Positive.
Negative.
No vote.
Each user gets one vote per suggestion and can change it anytime before the suggestion is closed.
The application should show all five members’ voting states, not just the total score. This helps identify whether someone hasn’t voted yet.
Suggestion statuses
Status
Meaning
Open
Voting/discussion is ongoing
Shortlisted
The band is interested
Accepted
Selected for the band to learn/play
Declined
Not selected
Added to setlist
Already included in an event
Important: A song getting four positive votes should not automatically be added to an event. The band should make the final decision.
Additional functionality
Each suggestion should support a small discussion area.
For example:
“We should do this in a lower key.”
“Need to try the acoustic version.”
“Neha can handle the keyboard intro.”
I would include comments in the first version if straightforward, but keep them secondary to voting.
FR-04: Event management
MVP — Essential
All five members can create events.
An event could be:
Regular band rehearsal.
Casual jam session.
Private event.
Public performance.
Other.
Event fields
Field
Description
Event name
Friday Jam
Event type
Rehearsal / Gig / Jam / Other
Date and time
Scheduled date
Venue
Optional location
Description
Event details
Status
Planning / Confirmed / Completed / Cancelled
Created by
Member
The Events page should have two major views:
Upcoming events
Events that are being planned or confirmed.
Past events
Completed events with their actual setlists and history.
FR-05: Setlist management
MVP — Essential
Every event has one setlist.
The user should be able to create a setlist using:
Songs already in the Songbook.
Songs from the Suggestions section.
Newly added songs.
Setlist operations:
Add a song.
Remove a song.
Reorder songs using drag and drop.
Set the planned key.
Add song-specific notes.
See the chord link.
See whether a song has been played before.
Example event setlist
Friday Jam
Confirmed
December 11 · 12 songs planned
1.
Wonderwall
Oasis
F# Minor
Ready
2.
Perfect
Ed Sheeran
G Major
Ready
3.
Hotel California
Eagles
B Minor
Learning
4.
Fix You
Coldplay
E Major
Ready
Illustrative first four entries of a 12-song setlist.
Add song
A useful feature here is showing the band’s readiness status alongside the setlist.
For example, if an upcoming event contains five songs that are still being learned, you can identify that before the actual event.
FR-06: Post-event performance tracking
MVP — Essential
This is where the application starts becoming a genuine long-term band management tool.
After the event, any member should be able to open the event and update the status of each setlist entry.
Each entry should have three possible states:
Planned.
Played.
Skipped.
When marking a song as played, capture:
Field
Description
Actual key
Key in which it was performed
Performance notes
Arrangement, mistakes, observations
Recorded by
Which member updated the record
Played date
Derived from the event date
Allow users to edit this information after the event.
Also allow adding a song that wasn’t in the original setlist. This handles impromptu songs.
Why keep planned and actual keys separately?
Suppose you planned Wonderwall in F# minor but eventually played it in E minor.
The historical record should say E minor, while the original planned key remains available for reference.
A song’s page should then automatically calculate:
Total performances.
Last played date.
Previous keys.
Events in which it was played.
Longest gap since its last performance.
This is much more useful than simply maintaining a checkbox saying “Played.”
FR-07: Song search and external metadata
MVP + incremental enhancement
This is an interesting part of your idea, but I would not start by integrating an AI provider.
I recommend a layered search experience.
Search workflow
Search song name or artist…
Internal Songbook results
Perfect
Ed Sheeran · Already exists
Existing
External search results
Perfect
Ed Sheeran · MusicBrainz
Select
Perfect
Acoustic cover · External result
Select
Add manually
My suggested implementation:
Search your internal Songbook first.
Search an external music metadata provider when necessary.
Show matching songs with title and artist.
Let the user select a result.
Prefill whatever metadata is available.
Let the user paste the chords URL.
Confirm before saving.
One possible metadata provider is MusicBrainz. Its API is free for non-commercial usage without an API key, subject to a one-request-per-second rate limit and identifying your application with a User-Agent. MusicBrainz +1
For chords, I would retain user-provided URLs rather than attempting to scrape chord websites. That keeps the application simpler and avoids relying on unsupported integrations.
Where does AI fit?
I would build a pluggable interface:
SongMetadataProvider
Potential implementations:
MusicBrainz provider.
Future Gemini provider.
Future alternative AI provider.
The AI provider can help identify the song, artist, common metadata and possibly useful reference links.
However, AI results should always be suggestions. It should not silently create or modify Songbook records.
AI integration is not a dependency for the core application.
FR-08: Home page and quick rehearsal mode
MVP — Essential UX
This is one of my most important recommendations.
The application should not require members to navigate through five screens every time they start jamming.
I suggest two different experiences.
A. Home page
Show:
Next upcoming event.
Its current setlist.
Songs waiting for votes.
Songs currently being learned.
Recently played songs.
Quick actions: Suggest a song, Create event, Add song.
B. Rehearsal mode
When a member opens an event, they can enter a dedicated rehearsal view.
Friday Jam
Rehearsal mode
Song 3 of 12
Hotel California
Eagles · B Minor
Chords
Reference
Arrangement notes
Start with acoustic intro. Keyboard joins after first verse.
Previous PlayedNext
Illustrative rehearsal interface
Ideally, the entire setlist should also be visible below this screen so members can quickly jump to another song.
This is where having a mobile-friendly website matters most. During a jam, nobody wants to navigate through a desktop-style administrative application.
A later enhancement can make the setlist available offline.
FR-09: Search, activity and history
The Songbook should provide useful filters without forcing users to understand complicated query parameters.
Some practical filters:
Filter
Example
Last played
Never / 30 days / 90 days
Play frequency
Most played / Least played
Learning status
New / Learning / Ready
Genre
Bollywood / Rock / Pop
Preferred key
G Major / E Minor
Contributor
Songs suggested by Arjun
The activity page can show a chronological feed:
Arjun added a song.
Zoya suggested a song for Friday Jam.
Dev voted on Hotel California.
Neha updated the key of Perfect.
Maya marked Wonderwall as played.
This gives everyone visibility into what is happening without relying on WhatsApp discussions.
I would keep email notifications out of the initial scope. The email/password login requirement is authentication, not necessarily a notification system.
4. Proposed navigation and screen structure
This is how I would organize the actual application.
BandHub
Your band’s shared workspace
Primary navigation
Home
Upcoming event and activity
Songbook
All songs and their history
Suggestions
Proposals and member votes
Events
Upcoming and past events
Secondary
Band members
My profile
Band settings (Admin)
On desktop, use a sidebar.
On mobile, use a bottom navigation bar with four items: Home, Songbook, Suggestions, Events.
A floating + action should make common tasks accessible from anywhere:
Suggest a song.
Add a song.
Create an event.
This is preferable to putting these actions inside nested menus.
5. Proposed data model
Since you are a developer, I would establish the data structure before asking an AI coding agent to generate screens.
I recommend PostgreSQL.
The initial entities would be:
Entity
Important fields
bands
id, name, created_at
band_members
band_id, user_id, role
songs
id, band_id, title, artist, chord_url, preferred_key, status, tags
suggestions
id, song_id, event_id, suggested_by, status
suggestion_votes
id, suggestion_id, user_id, vote
suggestion_comments
id, suggestion_id, user_id, comment
events
id, band_id, name, type, date, venue, status
event_setlist_items
id, event_id, song_id, sort_order, status, planned_key, actual_key, notes
There should be a few important database constraints:
1. Unique voting
UNIQUE(suggestion_id, user_id)
A member cannot submit multiple simultaneous votes on the same suggestion. Updating their vote replaces the previous one.
2. Event-specific suggestions
event_id in suggestions is nullable.
NULL = General suggestion.
Non-NULL = Suggestion for a specific event.
This avoids building two separate suggestion systems.
3. Play history
Do not maintain a separate manually editable last_played field.
Derive it from event_setlist_items where status is played.
Likewise, derive total play count and previous keys from the actual records.
An event can have multiple entries for the same song if it was performed more than once.
4. Song duplication
When adding a song, check the normalized title and artist within the band.
Show a warning when a likely duplicate exists, with the ability to reuse the existing song.
Do not enforce an overly strict unique constraint that prevents different covers or arrangements of the same song.
5. Band isolation
Every business record should belong to a band.
Even though the first version supports only one band, this will make future multi-band support considerably easier.
6. Recommended technical architecture
My recommendation is to build this as a single full-stack application rather than introducing microservices or a separate Java backend.
Web application / PWA
Responsive UI · Installable on mobile
Next.js + TypeScript
UI · Server actions · API routes · Validation
Clerk
Authentication and membership
Neon
PostgreSQL database
External integrations
MusicBrainz · Future AI provider · Reference links
Vercel deployment
Specific stack
Layer
Recommendation
Frontend
Next.js, React, TypeScript
UI
Tailwind CSS + shadcn/ui
Authentication
Clerk
Database
Neon PostgreSQL
ORM
Drizzle ORM
Hosting
Vercel
Validation
Zod
Form management
React Hook Form
Search
PostgreSQL initially
AI integration
Pluggable provider interface
PWA
Next.js PWA support
Why Clerk + Neon instead of immediately choosing Supabase?
Supabase is also a very good option and offers integrated authentication, database and realtime functionality.
However, its free projects can be paused after one week of inactivity. Its default authentication email provider also restricts delivery to pre-authorized addresses, so production email authentication requires custom SMTP. Supabase +1
For a band application that should remain accessible even when you haven’t jammed for a week, I would avoid that particular restriction.
Clerk’s current free plan supports password authentication, social sign-in including Google, invitations and basic Admin/Member organization roles. Its free organization functionality supports up to 20 members. Plans from $0/mo
Neon’s free Postgres plan currently includes 1 GB of storage and scales its compute to zero after five minutes of inactivity, resuming on the next connection. This can introduce a brief cold start, but is different from a project being paused after a week. GitHub +1
Vercel Hobby is free for personal projects and offers deployment integration, HTTPS and usage-limited functions. It should be adequate for this five-member application while usage remains within its limits. Vercel +1
The main trade-off is that Clerk and Neon are separate services, so the application needs to integrate authentication with database authorization. For a vibe-coded project, this is manageable, but the permissions must be implemented deliberately.
One important security requirement: Every backend operation must verify the authenticated user’s band membership and permissions. Do not trust a band ID sent by the browser. Also, never expose database credentials or Clerk secret keys to the frontend.
7. MVP scope — what we should actually build first
I would resist implementing every idea in the first release.
The most important outcome is to get all five members using it during actual rehearsals. We can evolve it based on usage.
Phase 1 — Usable application
Must have
Login and logout
Admin invitation of five members
Shared Songbook with search
Add/edit/archive songs
General and event-specific suggestions
Like/dislike voting
Events and setlists
Reorder setlist songs
Mark songs played/skipped
Capture actual key and performance notes
View song playing history
Mobile-responsive interface
Phase 2 — Better band experience
Next
PWA installation and home-screen shortcut
Dedicated rehearsal mode
Song comments and discussions
External song metadata search
Dashboard activity feed
Advanced filters and sorting
In-app notifications
Offline access to cached setlists
Phase 3 — Smart features
Later
Gemini or other AI metadata provider
Intelligent song recommendations
Suggest songs based on previous setlists
Identify songs that haven’t been played recently
Setlist balancing by genre, energy and duration
Export setlists to PDF
More detailed band statistics
One addition I would consider for Phase 3 is automatic setlist recommendations.
For example:
“Create a 90-minute acoustic setlist with 15 songs. Avoid songs we played at the last two events.”
The system could use your historical data, song duration, genre and readiness to propose a setlist.
That could be a genuinely interesting AI feature because the application would already have meaningful band-specific data.
8. Non-functional requirements
These matter because the application needs to survive beyond the initial excitement of building it.
Requirement
Expected behaviour
Mobile-first
Fully usable on a phone
Performance
Normal pages should feel immediate
Authentication
Persistent sessions, secure passwords
Authorization
Only band members can see band data
Data integrity
No duplicate votes or accidental duplicate songs
Reliability
Database backups/export strategy
Usability
Common operations accessible in very few steps
Maintainability
Modular code, validation and documented APIs
Extensibility
Future support for Google login and AI providers
I would also make a few UI decisions mandatory:
Never show a blank page after login. Always show the band’s current context.
Keep the current/upcoming event easily accessible.
Chord links must be easy to open during a rehearsal.
All five members should have equal visibility into suggestions and votes.
Don’t make users fill in metadata they don’t know. Only song title should be mandatory when creating a song.
Every important change should be saved immediately or have an obvious save action. Avoid fragile multi-step forms.
9. Key product decisions I recommend
There are a few areas where your initial requirements could lead to unnecessary complexity.
Your initial idea
My recommendation
Individual song lists
One shared Songbook
Master list and event lists
Songbook + Suggestions + Setlists
Different suggestion lists
One Suggestions board with optional event association
1–5 voting
Interested / Not interested
Admin controls everything
All members collaborate; admin manages users/settings
Manually track last played
Derive it from performance history
AI song search from day one
Internal search + external metadata provider first
Separate performance history management
Automatically derive history from event setlist records
Desktop-style dashboard
Mobile-first interface with rehearsal mode
One small refinement to the earlier song fields: I’d keep the Songbook status to New, Learning, Ready, and Archived. Whether a song is suggested, shortlisted or accepted should belong to the Suggestion record, not the Songbook status.
10. Definition of done — our first release
I would consider the MVP complete only when you can perform this entire workflow without needing WhatsApp or a separate spreadsheet.
A realistic example:
Arjun logs in and adds three new songs.
Zoya suggests two of those songs for an upcoming event.
All five members vote.
Neha creates the event and adds the shortlisted songs.
Maya changes the setlist order and specifies the keys.
During rehearsal, Dev opens the event on his phone and accesses the chord links.
After the rehearsal, any member marks the songs played and records their actual keys.
Anyone can later open the Songbook and see when those songs were last played.
The following must hold throughout:
No duplicate song records are created unnecessarily.
All five members see the same information.
A vote can be changed.
A song can appear in multiple events without losing its previous history.
Updating a previous performance doesn’t overwrite other performances.
The application remains usable on a mobile screen.
That’s the real acceptance test. Not how many features we’ve implemented.
11. What I would build first
My suggested repository structure:
bandhub/
├── app/
│   ├── (auth)/
│   │   └── login/
│   ├── (dashboard)/
│   │   ├── home/
│   │   ├── songs/
│   │   ├── suggestions/
│   │   ├── events/
│   │   └── members/
│   └── api/
├── components/
│   ├── layout/
│   ├── songs/
│   ├── suggestions/
│   ├── events/
│   └── shared/
├── features/
│   ├── songs/
│   ├── suggestions/
│   ├── events/
│   └── members/
├── lib/
│   ├── auth/
│   ├── db/
│   ├── validation/
│   └── integrations/
│       ├── music-search/
│       └── ai/
├── drizzle/
└── docs/
   ├── FRD.md
   ├── DATA_MODEL.md
   └── TECHNICAL_DESIGN.md
I would keep the backend domain logic in feature modules, use Drizzle for database access, and keep external providers behind interfaces. This is enough structure to make AI-generated code maintainable without turning a small hobby project into an enterprise application.
12. Let’s finalize the product behaviour
I think we have a good first version of the FRD. Before turning it into a detailed implementation specification, there is one product decision worth settling.
How should we treat songs that are added to the Songbook?
Option A — Every song goes into the shared Songbook
A member adds a song, and it immediately becomes visible to everyone. They can separately suggest it for playing. This keeps the Songbook comprehensive.
My recommendation
Option B — Only approved songs enter the Songbook
Suggestions remain separate. Only songs accepted by the band are added to the main Songbook. This keeps the Songbook smaller but creates an additional approval step.
Option A — All songs enter Songbook
Option B — Approved songs only
Confirm decision
My preference is Option A. For a five-person band, transparency and easy discovery are more valuable than maintaining a strictly curated catalog.
Once this is settled, the next deliverable should be a proper implementation-ready FRD with detailed user stories, screen behaviour, database schema, API contracts and acceptance criteria. That will give us a solid specification to feed into Cursor or another coding agent, rather than letting it invent product behaviour while generating code.