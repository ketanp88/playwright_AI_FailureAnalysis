import { APIRequestContext, Page } from "@playwright/test";
import { Assertion } from "playwright-ts-automationframework";

export class  PageBase extends Assertion {
    protected request: APIRequestContext;
    constructor(page: Page, request: APIRequestContext) {
        super(page);
        this.request = request;
    }

}