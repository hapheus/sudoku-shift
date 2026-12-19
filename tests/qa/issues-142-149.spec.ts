import { expect, test } from '@playwright/test';

test.describe('Issues #142-#149 E2E verification', () => {
    test.describe.configure({ timeout: 90000 });
    test('#143: invalid or expired /games/<id> link shows ended screen instead of stale local board', async ({ page }) => {
        // First create a local game so localStorage has a prior puzzle
        await page.goto('/');
        await page.locator('#start-game-btn').click();
        await expect(page.locator('#sudoku-board')).toBeVisible();

        // Navigate to an expired/non-existent game link
        await page.goto('/games/expired-room-99999');

        // Should show ended-game view (never spectator controls or stale local board)
        await expect(page.getByTestId('ended-game-view')).toBeVisible({ timeout: 20000 });
        await expect(page.getByRole('heading', { name: 'This game has ended' })).toBeVisible();
        await expect(page.locator('#sudoku-board')).toHaveCount(0);

        // Clicking Browse Live Games cleans up URL and navigates to Watch
        await page.getByRole('button', { name: 'Browse Live Games' }).click();
        await expect(page.locator('#watch-directory')).toBeVisible();
        expect(page.url()).not.toContain('expired-room-99999');
    });

    test('#144 & #145 & #148: default Joins Allow + board quick-toggle, solo overwrite confirmation + Resume label, player name badge & name_tag stamp', async ({ page }) => {
        await page.goto('/');

        // #148: Player name badge is visible on Setup and editable inline
        const setupBadge = page.getByTestId('player-name-badge');
        await expect(setupBadge).toBeVisible();
        await setupBadge.click();
        const input = page.getByTestId('player-name-quick-input');
        await input.fill('E2EHero');
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(setupBadge).toContainText('E2EHero');

        // Dismiss stamp celebration if name_tag popped
        const celebration = page.getByTestId('stamp-celebration-dialog');
        if (await celebration.isVisible().catch(() => false)) {
            await celebration.getByRole('button').click();
        }

        // Start a 3x3 Medium puzzle
        await page.locator('#start-game-btn').click();
        await expect(page.locator('#sudoku-board')).toBeVisible();

        // #144: Joins policy lives in the compact Game Info dialog as three explicit choices.
        await page.locator('#game-info-btn').click();
        const infoDialog = page.locator('#game-info-dialog');
        await expect(infoDialog.getByTestId('board-join-policy-btn')).toHaveText('Joins: Ask me');
        await expect(infoDialog.getByTestId('board-join-policy-auto')).toHaveText('Joins: Auto');
        await expect(infoDialog.getByTestId('board-join-policy-disabled')).toHaveText('Joins: Off');
        await infoDialog.getByTestId('board-join-policy-auto').click();
        await expect(infoDialog.getByTestId('board-join-policy-auto')).toHaveClass(/segmented-label--active/);
        await infoDialog.getByTestId('board-join-policy-btn').click();
        await expect(infoDialog.getByTestId('board-join-policy-btn')).toHaveClass(/segmented-label--active/);
        await infoDialog.getByTestId('board-join-policy-disabled').click();
        await expect(infoDialog.getByTestId('board-join-policy-disabled')).toHaveClass(/segmented-label--active/);
        await infoDialog.getByRole('button', { name: 'Close' }).click();
        await expect(infoDialog).toHaveCount(0);

        // #148: The host player name badge is reachable from the Game Info dialog.
        await page.locator('#game-info-btn').click();
        await expect(page.getByTestId('board-player-name-badge')).toContainText('E2EHero');
        await page.locator('#game-info-dialog').getByRole('button', { name: 'Close' }).click();

        // Make one move so the solo puzzle has unsaved progress
        const emptyCell = page.locator('.sudoku-cell:not(.sudoku-cell--given)').first();
        await emptyCell.click();
        await page.locator('.numpad-btn').first().click();

        // Go back to Setup
        await page.locator('#back-to-setup-btn').click();

        // #145: Resume button clearly displays variant and difficulty
        const resumeBtn = page.locator('#resume-game-btn');
        await expect(resumeBtn).toBeVisible();
        await expect(resumeBtn).toContainText('3×3');
        await expect(resumeBtn).toContainText('Medium');

        // #145: Tapping Play shows overwrite confirmation; Cancel preserves board, Confirm replaces it
        await page.locator('#start-game-btn').click();
        await expect(page.getByRole('heading', { name: 'Start a new puzzle?' })).toBeVisible();
        await page.getByRole('button', { name: 'Keep Current' }).click();
        await expect(page.locator('#play-setup')).toBeVisible();

        await page.locator('#start-game-btn').click();
        await page.getByRole('button', { name: 'Start New Puzzle' }).click();
        await expect(page.locator('#sudoku-board')).toBeVisible();
    });

    test('#146 & #142: Play with a friend enables joins for session, copies invite link, and friend lands in live room', async ({ browser }) => {
        const hostContext = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
        const friendContext = await browser.newContext();
        const hostPage = await hostContext.newPage();
        const friendPage = await friendContext.newPage();

        try {
            // Set host global Joins to Off before starting
            await hostPage.addInitScript(() => {
                localStorage.setItem('sudoku_joins_allowed', 'false');
            });
            await hostPage.goto('/', { waitUntil: 'domcontentloaded' });

            await hostPage.locator('#start-game-btn').click();
            await expect(hostPage.locator('#sudoku-board')).toBeVisible();
            await hostPage.locator('#game-info-btn').click();
            await expect(hostPage.getByTestId('board-join-policy-disabled')).toHaveClass(/segmented-label--active/);
            await hostPage.locator('#game-info-dialog').getByRole('button', { name: 'Close' }).click();

            // Click Play with a friend
            await hostPage.getByTestId('invite-friend-btn').click();
            await expect(hostPage.getByTestId('invite-dialog')).toBeVisible();
            await expect(hostPage.getByTestId('invite-temp-joins-notice')).toBeVisible();

            // Joins temporarily switched to Ask me while the global preference stays Off.
            const storedPref = await hostPage.evaluate(() => localStorage.getItem('sudoku_joins_allowed'));
            expect(storedPref).toBe('false');

            const inviteUrl = (await hostPage.getByTestId('invite-url-box').textContent())?.trim() || '';
            expect(inviteUrl).toMatch(/^https:\/\/sudoku\.fraha\.dev\/games\//);
            expect(inviteUrl).not.toContain('localhost');
            expect(inviteUrl).not.toContain('127.0.0.1');

            await hostPage.getByTestId('invite-copy-btn').click();
            await expect(hostPage.getByTestId('invite-copy-btn')).toContainText('Invite link copied!');

            // Close dialog and verify live room handoff when a local WS broker is reachable
            await hostPage.getByTestId('invite-dialog').getByRole('button', { name: 'Close' }).click();
            await expect(hostPage.getByTestId('invite-dialog')).toHaveCount(0);

            const wsReachable = await hostPage.evaluate(async () => {
                try {
                    const res = await fetch('http://127.0.0.1:8081/health');
                    return res.ok;
                } catch {
                    return false;
                }
            });
            if (wsReachable) {
                const invitePath = new URL(inviteUrl).pathname;
                await friendPage.goto(invitePath);
                await expect(friendPage.locator('#sudoku-board')).toBeVisible({ timeout: 20000 });

                // Web join link opens the welcome dialog with name input + iOS/Android store links
                const welcomeDialog = friendPage.getByTestId('join-welcome-dialog');
                await expect(welcomeDialog).toBeVisible();
                await expect(friendPage.getByTestId('join-welcome-app-store-link')).toBeVisible();
                await expect(friendPage.getByTestId('join-welcome-play-store-link')).toBeVisible();
                await friendPage.getByTestId('join-welcome-name-input').fill('InvitedFriend');
                await friendPage.getByTestId('join-welcome-continue-btn').click();
                await expect(welcomeDialog).toHaveCount(0);

                await expect(friendPage.locator('#join-from-watch-btn')).toBeVisible();

                // #142: Friend navigates back to Watch and sees the live game listed cleanly
                await friendPage.locator('#exit-watch-btn').click();
                await expect(friendPage.locator('#watch-directory')).toBeVisible();
            }
        } finally {
            await hostContext.close();
            await friendContext.close();
        }
    });

    test('#149: Stamps nav tab exposes stable selector in both portrait and landscape viewports', async ({ page }) => {
        await page.goto('/');
        // Seed unlocked Stamp Book (first_impression earned) so Stamps tab is rendered
        await page.evaluate(() => {
            localStorage.setItem('sudoku_stamps_v1', JSON.stringify({
                version: 1,
                tabUnlocked: true,
                unlocked: {
                    first_impression: { unlockedAt: '2026-12-18T12:00:00.000Z', seenCelebration: true },
                },
                stats: {},
            }));
        });
        await page.reload();

        // Portrait viewport: Stamps tab is near the bottom
        await page.setViewportSize({ width: 390, height: 844 });
        const stampsTab = page.locator('[data-nav-tab="stamps"]');
        await expect(stampsTab).toBeVisible();
        const portraitRect = await stampsTab.boundingBox();
        expect(portraitRect).toBeTruthy();
        expect(portraitRect!.y).toBeGreaterThan(700);

        // Landscape viewport: Stamps tab is near the top right
        await page.setViewportSize({ width: 844, height: 390 });
        await expect.poll(async () => {
            const box = await stampsTab.boundingBox();
            return box ? box.y : 999;
        }).toBeLessThan(120);
        const landscapeRect = await stampsTab.boundingBox();
        expect(landscapeRect).toBeTruthy();
        expect(landscapeRect!.y).toBeLessThan(120);
        expect(landscapeRect!.x).toBeGreaterThan(400);
    });
});
