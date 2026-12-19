import { expect, test } from '@playwright/test';
import { createSudokuGame, serializeGameState } from '../../src/domain/sudoku-engine.js';

const solution = [
    1, 2, 3, 4, 5, 6, 4, 5, 6, 1, 2, 3,
    2, 3, 1, 6, 4, 5, 5, 6, 4, 2, 3, 1,
    3, 1, 2, 5, 6, 4, 6, 4, 5, 3, 1, 2,
];

test.describe('Issues #142-#149 E2E verification', () => {
    test.describe.configure({ timeout: 90000 });
    for (const suffix of ['', '?watch=1']) {
        test(`#143: expired link ${suffix || '(invite)'} hides the local board`, async ({ page }) => {
            await page.goto('/');
            await page.locator('#start-game-btn').click();
            await expect(page.locator('#sudoku-board')).toBeVisible();
            await page.goto(`/games/expired-room-99999${suffix}`);
            await expect(page.getByTestId('ended-game-view')).toBeVisible({ timeout: 20000 });
            await expect(page.getByRole('heading', { name: 'This game has ended' })).toBeVisible();
            await expect(page.locator('#sudoku-board')).toHaveCount(0);
            await page.getByRole('tab', { name: 'Watch', exact: true }).click();
            await expect(page.locator('#watch-directory')).toBeVisible();
            expect(page.url()).not.toContain('expired-room-99999');
        });
    }

    test('#143 & #145: cancel verification through navigation and resume an untouched saved puzzle', async ({ page }) => {
        await page.routeWebSocket(/.*/, socket => socket.close());
        await page.goto('/');
        await expect(page.locator('#resume-game-btn')).toHaveCount(0);
        await page.locator('#start-game-btn').click();
        const original = await page.getByRole('gridcell').allTextContents();
        await page.locator('#back-to-setup-btn').click();
        await expect(page.locator('#resume-game-btn')).toBeVisible();
        await page.reload();
        await expect(page.locator('#resume-game-btn')).toBeVisible();
        await page.goto('/games/expired-room-navigation?watch=1');
        await expect(page.getByTestId('game-link-verifying')).toBeVisible();
        await page.getByRole('tab', { name: 'Settings', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
        await expect(page.getByTestId('game-link-verifying')).toHaveCount(0);
        expect(page.url()).not.toContain('expired-room-navigation');
        await page.getByRole('tab', { name: 'Play', exact: true }).click();
        await page.locator('#resume-game-btn').click();
        await expect.poll(() => page.getByRole('gridcell').allTextContents()).toEqual(original);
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

    test('#146 & #142: invite, approve, synchronize and solve a live co-op puzzle', async ({ browser, baseURL, page, request }) => {
        // Playwright's API request runs outside the browser's CORS context.
        const brokerAvailable = await request.get('http://127.0.0.1:8081/health', { timeout: 3000 })
            .then(response => response.ok(), () => false);
        test.skip(!process.env.CENTRIFUGO_E2E && !brokerAvailable, 'Local Centrifugo broker on port 8081 is unavailable');
        expect(brokerAvailable).toBe(true);
        const hostContext = await browser.newContext({ baseURL, permissions: ['clipboard-read', 'clipboard-write'] });
        const friendContext = await browser.newContext({ baseURL });
        const hostPage = await hostContext.newPage();
        const friendPage = await friendContext.newPage();
        let invitePath: string;
        try {
            const game = createSudokuGame({ variant: '2x3', difficulty: 'easy', solution, puzzle: solution.map((digit, index) => index < 3 ? 0 : digit) });
            await hostPage.addInitScript(snapshot => {
                localStorage.setItem('sudoku_solo_snapshot_v1', snapshot);
                localStorage.setItem('sudoku_variant', '2x3');
                localStorage.setItem('sudoku_difficulty', 'easy');
                localStorage.setItem('sudoku_joins_allowed', 'false');
                localStorage.setItem('sudoku_player_name', 'InviteHost');
            }, JSON.stringify({ gameState: serializeGameState(game), roomId: `invite-${Date.now()}` }));
            await hostPage.goto('/');
            await hostPage.locator('#start-game-btn').click();
            await expect(hostPage.locator('#sudoku-board')).toBeVisible();
            await hostPage.locator('#game-info-btn').click();
            await expect(hostPage.getByTestId('board-join-policy-disabled')).toHaveClass(/segmented-label--active/);
            await hostPage.locator('#game-info-dialog').getByRole('button', { name: 'Close' }).click();

            await hostPage.getByTestId('invite-friend-btn').click();
            await expect(hostPage.getByTestId('invite-dialog')).toBeVisible();
            await expect(hostPage.getByTestId('invite-temp-joins-notice')).toBeVisible();
            expect(await hostPage.evaluate(() => localStorage.getItem('sudoku_joins_allowed'))).toBe('false');
            const inviteUrl = (await hostPage.getByTestId('invite-url-box').textContent())?.trim() || '';
            expect(inviteUrl).toMatch(/^https:\/\/sudoku\.fraha\.dev\/games\//);
            invitePath = new URL(inviteUrl).pathname;
            await hostPage.getByTestId('invite-copy-btn').click();
            await expect(hostPage.getByTestId('invite-copy-btn')).toContainText('Invite link copied!');
            await hostPage.getByTestId('invite-dialog').getByRole('button', { name: 'Close' }).click();

            await friendPage.goto(invitePath);
            await expect(friendPage.locator('#sudoku-board')).toBeVisible({ timeout: 20000 });
            await expect(friendPage.locator('[data-index="3"]')).toHaveText('4');
            const welcomeDialog = friendPage.getByTestId('join-welcome-dialog');
            await expect(welcomeDialog).toBeVisible();
            await expect(friendPage.getByTestId('join-welcome-app-store-link')).toBeVisible();
            await expect(friendPage.getByTestId('join-welcome-play-store-link')).toBeVisible();
            await friendPage.getByTestId('join-welcome-name-input').fill('InvitedFriend');
            await friendPage.getByTestId('join-welcome-continue-btn').click();
            await expect(welcomeDialog).toHaveCount(0);

            const joinButton = friendPage.locator('#join-from-watch-btn');
            await expect(joinButton).toBeVisible();
            // Presence changes after verification must still update the join control.
            await hostPage.locator('#game-info-btn').click();
            await hostPage.getByTestId('board-join-policy-disabled').click();
            await expect(joinButton).toHaveCount(0);
            await hostPage.getByTestId('board-join-policy-btn').click();
            await expect(joinButton).toBeVisible();
            await hostPage.locator('#game-info-dialog').getByRole('button', { name: 'Close' }).click();

            await joinButton.click();
            await hostPage.getByRole('button', { name: 'Allow', exact: true }).click();
            await expect(friendPage.locator('.player-controls')).toBeVisible();
            await hostPage.locator('[data-index="0"]').click();
            await hostPage.keyboard.press('1');
            await expect(friendPage.locator('[data-index="0"]')).toHaveText('1');
            await friendPage.locator('[data-index="1"]').click();
            await friendPage.keyboard.press('2');
            await expect(hostPage.locator('[data-index="1"]')).toHaveText('2');
            await friendPage.locator('[data-index="2"]').click();
            await friendPage.keyboard.press('3');
            await expect(hostPage.locator('[data-index="2"]')).toHaveText('3');
            await expect(hostPage.getByText('Puzzle Solved', { exact: true })).toBeVisible();
            await expect(friendPage.getByText('Puzzle Solved', { exact: true })).toBeVisible();
            await expect(hostPage.getByRole('row', { name: /InvitedFriend/ })).toContainText('2');
        } finally {
            await hostContext.close();
            await friendContext.close();
        }
        // A newly arriving user must not reopen an ended room from retained history.
        await page.goto(invitePath!);
        await expect(page.getByTestId('ended-game-view')).toBeVisible({ timeout: 20000 });
        await expect(page.locator('#sudoku-board')).toHaveCount(0);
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
