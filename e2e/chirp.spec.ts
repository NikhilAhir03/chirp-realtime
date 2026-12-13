import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Two people in two separate browsers, against the real Docker stack:
 * Bob follows Alice, Alice posts, Bob sees it arrive live, likes and replies,
 * and Alice sees the like count and notifications update without reloading.
 */
const run = Date.now().toString(36).slice(-5);
const alice = `alice_${run}`;
const bob = `bob_${run}`;

async function signUp(browser: Browser, username: string, displayName: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Display name').fill(displayName);
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByText('● Live')).toBeVisible(); // socket connected
  return page;
}

test('live posts, likes, replies and notifications between two users', async ({ browser }) => {
  const a = await signUp(browser, alice, 'Alice Rao');
  const b = await signUp(browser, bob, 'Bob Iyer');

  // Bob follows Alice from her profile.
  await b.goto(`/u/${alice}`);
  const profile = b.locator('.profile');
  await profile.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(profile.getByRole('button', { name: 'Following' })).toBeVisible();
  await b.getByRole('link', { name: 'Home' }).click();

  // Alice gets a live follow notification.
  await expect(a.getByLabel('1 unread')).toBeVisible();

  // Alice posts; Bob's timeline offers it live behind a banner.
  await a.getByLabel("What's happening?").fill('Shipping real-time feeds today #launch @' + bob);
  await a.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(a.locator('.post').first()).toContainText('Shipping real-time feeds today');

  await b.getByRole('button', { name: 'Show 1 new post' }).click();
  const post = b.locator('.post').first();
  await expect(post).toContainText('Shipping real-time feeds today');

  // Bob likes it: Alice's like count updates live.
  await post.getByRole('button', { name: 'Like' }).click();
  await expect(post.getByRole('button', { name: 'Unlike' })).toContainText('1');
  await expect(a.locator('.post').first().getByRole('button', { name: 'Like' })).toContainText('1');

  // Bob replies from the post page.
  await post.getByText('Shipping real-time feeds today').click();
  await b.getByLabel(`Reply to @${alice}`).fill('Congrats, it is fast!');
  await b.getByRole('button', { name: 'Reply' }).click();
  await expect(b.locator('.post').nth(1)).toContainText('Congrats, it is fast!');

  // Alice sees all notifications.
  await a.getByRole('link', { name: /Notifications/ }).click();
  const list = a.locator('.notifications');
  await expect(list).toContainText('followed you');
  await expect(list).toContainText('liked your post');
  await expect(list).toContainText('replied to your post');

  // Hashtag page.
  await b.goto('/tag/launch');
  await expect(b.locator('.post')).toContainText('Shipping real-time feeds today');

  // Screenshot for the README: Bob's home timeline.
  await b.getByRole('link', { name: 'Home' }).click();
  await expect(b.locator('.post').first()).toBeVisible();
  await b.screenshot({ path: process.env.SCREENSHOT ?? 'screenshot.png' });
});
