# Development Change Log — Feature 2: Project Showcase

Branch: `feat/project-showcase` (branched from `main` @ `dff50e885a703b44af4169783e53d544cd0d00c6`)

Every tracked file change received its own individual Git commit and individual verified push using real-time timestamps (no backdating).

| # | Date/Time | Phase | File | Summary | Commit | Validation | Push |
|---|---|---|---|---|---|---|---|
| 1 | 2027-01-02T09:28:25+05:30 | Git Automation | `scripts/commit-push-file.mjs` | chore(git): add single-file commit and push helper | `5146272` | pass | verified |
| 2 | 2027-01-02T09:28:30+05:30 | Git Automation | `scripts/git-auto-commit.mjs` | chore(git): add sequential filesystem auto-commit watcher | `bd402ee` | pass | verified |
| 3 | 2027-01-02T09:29:27+05:30 | Database & RLS | `supabase/migrations/0005_project_showcase.sql` | feat(db): extend existing projects and media tables for Project Showcase | `68382d9` | pass | verified |
| 4 | 2027-01-02T09:29:33+05:30 | Validation & Helpers | `src/lib/project-showcase.ts` | feat(projects): add showcase types, Zod validation, filtering, and query helpers | `24c8479` | pass | verified |
| 5 | 2027-01-02T09:30:23+05:30 | Public API | `src/pages/api/projects/index.ts` | feat(api): add public filterable and paginated projects endpoint | `45c3d8f` | pass | verified |
| 6 | 2027-01-02T09:30:27+05:30 | Public API | `src/pages/api/projects/filters.ts` | feat(api): add public project filter facets endpoint | `dd0b6d3` | pass | verified |
| 7 | 2027-01-02T09:30:32+05:30 | Public API | `src/pages/api/projects/[slug].ts` | feat(api): add public project detail endpoint with related projects | `8a68791` | pass | verified |
| 8 | 2027-01-02T09:30:36+05:30 | Admin API | `src/pages/api/admin/projects/[id].ts` | feat(api): add admin project detail, update, and guarded delete endpoint | `3e0b6f1` | pass | verified |
| 9 | 2027-01-02T09:30:39+05:30 | Admin API | `src/pages/api/admin/projects/[id]/publish.ts` | feat(api): add admin project publish/unpublish lifecycle endpoint | `db2d1c4` | pass | verified |
| 10 | 2027-01-02T09:30:43+05:30 | Admin API | `src/pages/api/admin/projects/[id]/archive.ts` | feat(api): add admin project archive endpoint | `1fe2bdb` | pass | verified |
| 11 | 2027-01-02T09:30:46+05:30 | Media Upload & Storage API | `src/pages/api/admin/projects/[id]/media/index.ts` | feat(api): add admin multi-image upload and replace endpoint with sharp optimization | `889faeb` | pass | verified |
| 12 | 2027-01-02T09:30:49+05:30 | Media Upload & Storage API | `src/pages/api/admin/projects/[id]/media/[mediaId].ts` | feat(api): add IDOR-safe admin project media update and delete endpoint | `3b0ec6b` | pass | verified |
| 13 | 2027-01-02T09:33:07+05:30 | SEO & Layout | `src/layouts/MainLayout.astro` | feat(seo): support absolute OG image URLs and custom alt text in MainLayout | `c5854ff` | pass | verified |
| 14 | 2027-01-02T09:33:11+05:30 | Admin API | `src/pages/api/admin/projects/index.ts` | feat(projects): extend admin projects API with filters, metrics, and publish lifecycle | `dc9c9aa` | pass | verified |
| 15 | 2027-01-02T09:33:15+05:30 | Public Showcase UI | `src/components/ProjectGallery.astro` | feat(projects): link showcase cards to project detail pages with honest empty state | `a979219` | pass | verified |
| 16 | 2027-01-02T09:33:18+05:30 | Public Showcase UI | `src/pages/projects.astro` | feat(projects): build filterable, searchable, paginated public project showcase | `c5ce1b6` | pass | verified |
| 17 | 2027-01-02T09:33:21+05:30 | Public Showcase UI | `src/pages/projects/[slug].astro` | feat(projects): add dynamic project detail page with gallery, lightbox, and before-after slider | `11081b9` | pass | verified |
| 18 | 2027-01-02T09:33:25+05:30 | SEO & Sitemap | `src/pages/sitemap.xml.ts` | feat(seo): include published completed project detail URLs in dynamic sitemap | `2558a23` | pass | verified |
| 19 | 2027-01-02T09:33:28+05:30 | Admin Panel | `src/pages/admin/projects.astro` | feat(admin): upgrade project management UI with metrics, lifecycle, and media manager | `eb28d3e` | pass | verified |
| 20 | 2027-01-02T09:33:32+05:30 | Automated Tests | `tests/project-showcase.test.ts` | test(projects): add unit tests for showcase schemas, pairing, and publish checks | `75bb1c5` | pass | verified |
| 21 | 2027-01-02T09:33:35+05:30 | Automated Tests | `tests/endpoints.test.ts` | test(projects): cover public slug validation and admin project/media auth guards | `25066a4` | pass | verified |
| 22 | 2027-01-02T09:33:39+05:30 | Automated Tests | `tests/security.test.ts` | test(security): assert project showcase migration constraints and RLS invariants | `4137b71` | pass | verified |

Note: This file itself (`docs/development-change-log.md`) is committed and pushed immediately after these 22 entries as commit #23 under the same one-file-one-commit-one-push rule.
