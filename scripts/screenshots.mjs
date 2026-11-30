import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { io } from "socket.io-client";

const base = process.env.BASE_URL || "http://127.0.0.1:43123";
const out = "/opt/cursor/artifacts";
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const host = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await host.newPage();

await page.goto(`${base}/host/login`);
await page.getByLabel("Host password").fill("thunderbird");
await page.getByRole("button", { name: "Sign in" }).click();
try {
  await page.getByRole("heading", { name: "Quiz library" }).waitFor({ timeout: 15000 });
} catch (error) {
  console.error("url", page.url());
  console.error(await page.locator("body").innerText());
  await page.screenshot({ path: `${out}/debug_login.png` });
  throw error;
}
await page.getByRole("button", { name: "Present" }).click();
await page.waitForURL(/\/host\/live\/\d{6}/);
const pin = page.url().match(/(\d{6})$/)[1];

const sockets = ["Ava", "Luis", "Priya", "Noah", "Mina"].map((nickname) => {
  const socket = io(base, { transports: ["websocket"] });
  socket.on("connect", () => socket.emit("player:join", { pin, nickname }));
  return socket;
});

await page.getByText("Ava").waitFor();
await page.getByText("Mina").waitFor();
await page.screenshot({ path: `${out}/host_lobby_clean.png` });

await page.getByRole("button", { name: "Start quiz" }).click();
await page.getByText("Question 1 of 8").waitFor();
await page.screenshot({ path: `${out}/projector_question_clean.png` });

const phone = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const mobile = await phone.newPage();
await mobile.goto(`${base}/join?pin=${pin}`);
await mobile.getByLabel("Nickname").fill("Jordan");
await mobile.getByRole("button", { name: "Join game" }).click();
await mobile.getByRole("button", { name: /Red triangle/ }).waitFor();
await mobile.screenshot({ path: `${out}/phone_answer_screen.png` });
await mobile.getByRole("button", { name: /Red triangle/ }).click();
await mobile.getByText("Locked in").waitFor();

for (const socket of sockets) {
  socket.emit("player:answer", { choiceIndex: 0 });
}
const next = page.locator("footer").getByRole("button", { name: "Next", exact: true });
await next.waitFor();
await next.click();
await page.getByRole("heading", { name: "Leaderboard" }).waitFor();
await page.screenshot({ path: `${out}/leaderboard.png` });

for (const socket of sockets) socket.close();
await browser.close();
console.log(`screenshots saved for pin ${pin}`);
