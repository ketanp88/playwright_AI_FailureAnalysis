import { APIRequestContext, Page } from "@playwright/test";
import { WebControl } from "playwright-ts-automationframework";
import { PageBase } from "./PageBase.pom";

export class LoginPage extends PageBase {

        constructor(page: Page, request: APIRequestContext) {
        super(page, request);
    }

    emailIdTxtbx = new WebControl(this.page.getByRole('textbox', { name: 'Username' }), "Email Id textbox");
    passwordTxtbx = new WebControl(this.page.getByRole('textbox', { name: 'Password' }), "Password textbox");
    loginBtn = new WebControl(this.page.getByRole('button', { name: 'Login' }), "Login button");
    dashboardHeader = new WebControl(this.page.getByRole('heading', { name: 'Dashboard' }), "Dashboard header");

    async doLogin(emailId: string, password: string) {
        await this.type(this.emailIdTxtbx, emailId);
        await this.type(this.passwordTxtbx, password);
        await this.waitTillElementIsPresent(this.loginBtn);
        await this.click(this.loginBtn, true);
    }

}