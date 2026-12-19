import { expect, type Page } from '@playwright/test';

/** Start a real room for spectator UI checks instead of displaying a local fallback board. */
export async function openLiveWatchFixture(page: Page, baseURL: string, variant = '3x3') {
    const hostContext = await page.context().browser()!.newContext({ baseURL });
    try {
        const host = await hostContext.newPage();
        await host.addInitScript(variant => {
            localStorage.setItem('sudoku_variant', variant);
            localStorage.setItem('sudoku_lang', 'en');
            localStorage.setItem('sudoku_joins_allowed', 'true');
        }, variant);
        await host.goto('/');
        await host.locator('#start-game-btn').click();
        await host.getByTestId('invite-friend-btn').click();
        const invite = await host.getByTestId('invite-url-box').innerText();
        await host.getByTestId('invite-dialog').getByRole('button', { name: 'Close' }).click();
        await page.goto(`${new URL(invite).pathname}?watch=1`);
        await expect(page.locator('#sudoku-board')).toBeVisible({ timeout: 20000 });
        return hostContext;
    } catch (error) {
        await hostContext.close();
        throw error;
    }
}
