import { test, expect, request } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage.pom';

let loginPage: LoginPage;
test.beforeEach(async ({ page, request }) => {
  loginPage = new LoginPage(page, request);
  await loginPage.initializeBrowser();
});

test('Validate login with valid credentials user should logged in', async () => {
  await loginPage.doLogin('admin', 'admijkahsgfn123');
  await loginPage.verifyIsDisplayed(loginPage.dashboardHeader);
});


