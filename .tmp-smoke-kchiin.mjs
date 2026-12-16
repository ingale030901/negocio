import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { createHash, createHmac, randomBytes } from "node:crypto";

const BASE = "http://localhost:3100";
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9231;
const profile = mkdtempSync(join(tmpdir(), "negocio-kchiin-smoke-"));
const prisma = new PrismaClient();

const env = readFileSync(".env", "utf8");
const secret = env.match(/^SESSION_SECRET="?([^"\r\n]+)"?/m)?.[1];
if (!secret) throw new Error("SESSION_SECRET no encontrado");

async function sessionCookieFor(userId) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + 60 * 60 * 1000;
  await prisma.session.create({
    data: {
      tokenHash: createHash("sha256").update(token).digest("hex"),
      userId,
      expiresAt: new Date(expiresAt),
    },
  });
  return `${expiresAt}.${token}.${createHmac("sha256", secret).update(`${expiresAt}.${token}`).digest("hex")}`;
}

function cubaDayKey(date = new Date()) {
  return new Date(date.getTime() - 5 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

const admin = await prisma.user.findUnique({
  where: { email: "admin@negocio.cu" },
});
const cashier = await prisma.user.findUnique({
  where: { email: "caja@negocio.cu" },
});
if (!admin || !cashier) throw new Error("Usuarios demo no encontrados");
const adminCookie = await sessionCookieFor(admin.id);
const cashierCookie = await sessionCookieFor(cashier.id);
const todayKey = cubaDayKey();
const summaryBefore = await prisma.dailySummary.findUnique({
  where: { accountId_date: { accountId: admin.accountId, date: todayKey } },
});

const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--window-size=1366,900",
    "about:blank",
  ],
  { stdio: "ignore" }
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitDebug() {
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) return;
    } catch {}
    await sleep(150);
  }
  throw new Error("debugger no listo");
}

async function openPage(url, cookieValue) {
  const target = await (
    await fetch(
      `http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`,
      { method: "PUT" }
    )
  ).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");
  if (cookieValue) {
    await send("Network.deleteCookies", { name: "negocio_session", url: BASE });
    await send("Network.setCookie", {
      name: "negocio_session",
      value: cookieValue,
      url: BASE,
      path: "/",
    });
  }
  const page = {
    target,
    ws,
    send,
    events,
    async eval(expression) {
      const result = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails) {
        throw new Error(
          result.exceptionDetails.exception?.description ??
            result.exceptionDetails.text
        );
      }
      return result.result.value;
    },
    async navigate(path, waitMs = 1300) {
      await send("Page.navigate", { url: `${BASE}${path}` });
      await sleep(waitMs);
    },
    async click(script) {
      const point = await this.eval(
        `(() => { const el = ${script}; return el ? true : false; })()`
      );
      if (!point) throw new Error(`elemento no encontrado: ${script}`);
      await this.eval(
        `(() => { const el = ${script}; if (!el) throw new Error('no el'); el.scrollIntoView({block:'center'}); el.click(); return true; })()`
      );
      await sleep(250);
    },
    async realClick(script) {
      const point = await this.eval(
        `(() => { const el = ${script}; if (!el) return null; el.scrollIntoView({block:'center'}); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`
      );
      if (!point) throw new Error(`elemento no encontrado: ${script}`);
      await send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: point.x,
        y: point.y,
      });
      await send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x: point.x,
        y: point.y,
        button: "left",
        clickCount: 1,
      });
      await send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x: point.x,
        y: point.y,
        button: "left",
        clickCount: 1,
      });
      await sleep(300);
    },
    async waitFor(expression, label, timeout = 15000) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        try {
          if (await this.eval(expression)) return;
        } catch {}
        await sleep(150);
      }
      const url = await this.eval("location.href").catch(() => "?");
      const snippet = await this
        .eval("document.body.innerText.slice(0, 600)")
        .catch(() => "?");
      throw new Error(`Timeout ${label} URL=${url}\n${snippet}`);
    },
    async setValue(selector, value) {
      const ok = await this.eval(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
        setter.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`);
      if (!ok) throw new Error(`campo no encontrado: ${selector}`);
      await sleep(150);
    },
    async close() {
      ws.close();
      await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`).catch(
        () => {}
      );
    },
  };
  if (cookieValue) {
    await page.navigate(url, 1300);
  }
  return page;
}

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}

let page;
try {
  await waitDebug();
  page = await openPage("/", adminCookie);

  const routeChecks = [
    ["/", ["Resumen", "Kchiin"]],
    ["/vender", ["Arroz 1kg", "Carrito"]],
    ["/ventas", ["Historial", "Ana González"]],
    ["/caja", ["Caja", "Desglose del turno", "Cerrar caja"]],
    ["/reportes", ["Reportes", "Métodos de pago", "Resumen diario y cierres", "Mixto", "Doble moneda"]],
    ["/admin", ["Panel del propietario", "Usuarios del sistema", "Cuenta del negocio", "Resumen diario de operaciones"]],
    ["/almacenes", ["Almacén principal", "Categorías"]],
    ["/empleados", ["Yordan Pérez", "Roles", "Turnos"]],
    ["/compras", ["Compras", "Distribuidora La Estrella"]],
    ["/perdidas", ["Pérdidas"]],
    ["/elaboracion", ["Pizza de queso", "Sub-ficha"]],
    ["/vencimientos", ["Vencimientos"]],
    ["/clientes", ["Ana González"]],
    ["/proveedores", ["Distribuidora La Estrella"]],
    ["/gastos", ["Gastos", "Alquiler"]],
    ["/impuestos", ["Impuestos", "IVA"]],
  ];

  for (const [path, expected] of routeChecks) {
    page.events.length = 0;
    await page.navigate(path, 400);
    let text = "";
    let missing = expected;
    const start = Date.now();
    while (Date.now() - start < 8000) {
      text = await page.eval("document.body.innerText").catch(() => "");
      missing = expected.filter((needle) => !text.includes(needle));
      if (missing.length === 0) break;
      await sleep(200);
    }
    const errors = page.events
      .filter(
        (event) =>
          event.method === "Runtime.exceptionThrown" ||
          (event.method === "Log.entryAdded" &&
            event.params?.entry?.level === "error")
      )
      .map((event) =>
        event.method === "Runtime.exceptionThrown"
          ? event.params.exceptionDetails.exception?.description ??
            event.params.exceptionDetails.text
          : event.params.entry.text
      );
    check(
      `Ruta ${path}`,
      missing.length === 0 && errors.length === 0,
      `${missing.length ? "faltan=" + missing.join("|") : ""}${errors.length ? " errores=" + errors.join("|") : ""}`
    );
  }

  // Admin nav link visible for admin.
  await page.navigate("/", 400);
  await page
    .waitFor(
      `document.body.innerText.includes("Panel de administración")`,
      "enlace admin en menú",
      8000
    )
    .catch(() => null);
  const adminNav = await page.eval(
    `document.body.innerText.includes("Panel de administración")`
  );
  check("Admin ve enlace Panel de administración en el menú", adminNav);

  // Admin creates user through UI.
  await page.navigate("/admin");
  await page.waitFor(`document.body.innerText.includes("Usuarios del sistema")`, "admin cargado");
  const testEmail = `operador.${Date.now()}@negocio.cu`;
  await page.setValue("#new-user-name", "Operador Prueba");
  await page.setValue("#new-user-email", testEmail);
  await page.setValue("#new-user-password", "Operador2026!");
  await page.click(
    `[...document.querySelectorAll('button[type="submit"]')].find(b => b.textContent.includes("Crear usuario"))`
  );
  await page.waitFor(
    `document.body.innerText.includes("Usuario creado y listo para iniciar sesión")`,
    "usuario creado"
  );
  const created = await prisma.user.findUnique({ where: { email: testEmail } });
  check(
    "Panel admin crea usuario vinculado a la cuenta",
    Boolean(created) &&
      created.role === "CASHIER" &&
      created.active &&
      created.accountId === admin.accountId,
    created ? `accountId=${created.accountId}` : "no existe"
  );

  // Admin edits user name through dialog.
  await page.waitFor(`document.body.innerText.includes(${JSON.stringify(testEmail)})`, "usuario en lista");
  await page.click(`(() => {
    const rows = [...document.querySelectorAll("section div.divide-y > div")];
    const row = rows.find(r => r.textContent.includes(${JSON.stringify(testEmail)}));
    return row ? [...row.querySelectorAll("button")].find(b => b.textContent.includes("Editar")) : null;
  })()`);
  await page.waitFor(`document.body.innerText.includes("Editar usuario")`, "dialog editar");
  await page.setValue("#edit-user-name", "Operador Editado");
  await page.click(
    `[...document.querySelectorAll('[role="dialog"] button[type="submit"]')].find(b => b.textContent.includes("Guardar cambios"))`
  );
  await page.waitFor(
    `document.body.innerText.includes("Usuario actualizado correctamente")`,
    "usuario actualizado"
  );
  const edited = await prisma.user.findUnique({ where: { email: testEmail } });
  check("Panel admin edita usuario", edited?.name === "Operador Editado", edited?.name);

  // Admin updates account rate and restores it.
  await page.waitFor(
    `Boolean([...document.querySelectorAll('button')].find(b => b.textContent.includes("Guardar configuraci") && !b.disabled))`,
    "formulario de cuenta listo"
  );
  await page.setValue("#account-rate", "330");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.includes("Guardar configuraci"))`
  );
  await page.waitFor(
    `document.body.innerText.includes("tasa de cambio actualizadas")`,
    "cuenta actualizada"
  );
  const account330 = await prisma.account.findUnique({ where: { id: admin.accountId } });
  check("Panel admin actualiza tasa de toque", Number(account330?.usdToCupRate) === 330, String(account330?.usdToCupRate));
  await page.waitFor(`Boolean(document.querySelector("#account-rate"))`, "campo tasa tras refresco");
  await page.waitFor(
    `Boolean([...document.querySelectorAll('button')].find(b => b.textContent.includes("Guardar configuraci") && !b.disabled))`,
    "botón de cuenta habilitado"
  );
  await page.setValue("#account-rate", "320");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.includes("Guardar configuraci"))`
  );
  let account320 = account330;
  for (let i = 0; i < 20; i += 1) {
    await sleep(200);
    account320 = await prisma.account.findUnique({ where: { id: admin.accountId } });
    if (Number(account320?.usdToCupRate) === 320) break;
  }
  check("Tasa de toque restaurada a 320", Number(account320?.usdToCupRate) === 320, String(account320?.usdToCupRate));

  // Admin deletes test user through confirm dialog.
  await page.click(`(() => {
    const rows = [...document.querySelectorAll("section div.divide-y > div")];
    const row = rows.find(r => r.textContent.includes(${JSON.stringify(testEmail)}));
    return row ? [...row.querySelectorAll("button")].find(b => b.textContent.includes("Eliminar")) : null;
  })()`);
  await page.waitFor(`document.body.innerText.includes("Confirmar eliminación")`, "confirmar eliminación");
  await page.click(
    `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.includes("eliminar"))`
  );
  await sleep(900);
  const deleted = await prisma.user.findUnique({ where: { email: testEmail } });
  check("Panel admin elimina usuario", deleted === null);

  // POS: mixed payment sale.
  await page.navigate("/vender");
  await page.waitFor(`document.body.innerText.includes("Arroz 1kg")`, "POS cargado");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.includes("Arroz 1kg") && b.textContent.includes("150"))`
  );
  await page.waitFor(`document.body.innerText.includes("en el carrito")`, "producto agregado");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === "Mixto")`
  );
  await page.waitFor(`Boolean(document.querySelector("#mixed-transfer"))`, "campo mixto");
  await page.setValue("#mixed-transfer", "60");
  await page.waitFor(`document.body.innerText.includes("Transferencia (60%)")`, "porcentaje mixto");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.includes("Cobrar $"))`
  );
  await page.waitFor(`document.body.innerText.includes("Venta registrada")`, "venta mixta registrada");
  const mixedSale = await prisma.movement.findFirst({
    where: { type: "SALE", paymentMethod: "MIXED" },
    orderBy: { createdAt: "desc" },
    include: { items: true, payments: true },
  });
  const mixedTotal = mixedSale?.items.reduce((acc, i) => acc + i.quantity * i.unitPrice, 0) ?? 0;
  const mixedPay = mixedSale?.payments[0];
  check(
    "Venta mixta guarda pago normalizado 40/60",
    Boolean(mixedSale && mixedPay) &&
      mixedPay.method === "MIXED" &&
      mixedPay.cashPercent === 40 &&
      mixedPay.transferPercent === 60 &&
      Math.abs(Number(mixedPay.cashAmount) - Math.round(mixedTotal * 0.4 * 100) / 100) < 0.011 &&
      Math.abs(Number(mixedPay.transferAmount) - Math.round((mixedTotal - Math.round(mixedTotal * 0.4 * 100) / 100) * 100) / 100) < 0.011,
    mixedPay
      ? `total=${mixedTotal} cash=${mixedPay.cashAmount} transfer=${mixedPay.transferAmount}`
      : "sin fila de pago"
  );

  // POS: dual currency sale.
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.includes("Nueva venta"))`
  );
  await page.waitFor(`document.body.innerText.includes("Arroz 1kg")`, "POS de nuevo");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.includes("Arroz 1kg") && b.textContent.includes("150"))`
  );
  await page.waitFor(`document.body.innerText.includes("en el carrito")`, "producto 2 agregado");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === "Doble moneda")`
  );
  await page.waitFor(`Boolean(document.querySelector("#dual-usd"))`, "campo doble moneda");
  await page.setValue("#dual-usd", "0.2");
  await page.waitFor(`document.body.innerText.includes("Resto en efectivo CUP")`, "vista previa dual");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.includes("Cobrar $"))`
  );
  await page.waitFor(`document.body.innerText.includes("Venta registrada")`, "venta dual registrada");
  const dualSale = await prisma.movement.findFirst({
    where: { type: "SALE", paymentMethod: "DUAL" },
    orderBy: { createdAt: "desc" },
    include: { items: true, payments: true },
  });
  const dualTotal = dualSale?.items.reduce((acc, i) => acc + i.quantity * i.unitPrice, 0) ?? 0;
  const dualPay = dualSale?.payments[0];
  check(
    "Venta doble moneda guarda USD y resto CUP con tasa 320",
    Boolean(dualSale && dualPay) &&
      dualPay.method === "DUAL" &&
      dualPay.currency === "CUP" &&
      Number(dualPay.usdAmount) === 0.2 &&
      Number(dualPay.exchangeRate) === 320 &&
      Math.abs(Number(dualPay.cupAmount) - Math.round((dualTotal - 64) * 100) / 100) < 0.011,
    dualPay ? `total=${dualTotal} usd=${dualPay.usdAmount} cup=${dualPay.cupAmount}` : "sin fila"
  );

  // Daily summary updated after sales.
  const summaryAfterSales = await prisma.dailySummary.findUnique({
    where: { accountId_date: { accountId: admin.accountId, date: todayKey } },
    include: { lines: true },
  });
  const hasMixedLine = summaryAfterSales?.lines.some(
    (line) => line.kind === "SALE" && line.method === "MIXED" && line.currency === "CUP"
  );
  const hasDualLine = summaryAfterSales?.lines.some(
    (line) => line.kind === "SALE" && line.method === "DUAL" && line.currency === "CUP"
  );
  check(
    "Resumen diario incluye líneas MIXED y DUAL",
    Boolean(hasMixedLine && hasDualLine) &&
      (summaryAfterSales?.salesCount ?? 0) >= (summaryBefore?.salesCount ?? 0) + 2,
    `ventas=${summaryBefore?.salesCount}→${summaryAfterSales?.salesCount}`
  );

  // Reports show new payment methods and daily summary.
  await page.navigate("/reportes");
  const reportsText = await page.eval("document.body.innerText");
  check(
    "Reportes muestra Mixto, Doble moneda y resumen diario",
    reportsText.includes("Mixto") &&
      reportsText.includes("Doble moneda") &&
      reportsText.includes("Resumen diario y cierres")
  );

  // Cash close with denomination counts.
  await page.navigate("/caja");
  await page.waitFor(`document.body.innerText.includes("Cerrar caja")`, "caja cargada");
  await page.click(
    `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === "Cerrar caja")`
  );
  await page.waitFor(
    `document.body.innerText.includes("Billetes y monedas CUP")`,
    "diálogo de cierre"
  );
  const prefilled = await page.eval(`(() => {
    const inputs = [...document.querySelectorAll('[role="dialog"] input[type="number"]')];
    return { count: inputs.length, first: inputs[0]?.value ?? "", values: inputs.map(i => i.value) };
  })()`);
  const incrementValue = String(Number(prefilled.first || 0) + 1);
  await page.setValue(`[role="dialog"] input[type="number"]`, incrementValue);
  await page.waitFor(
    `document.body.innerText.includes("Confirmar cierre")`,
    "cierre listo"
  );
  await page.click(
    `[...document.querySelectorAll('[role="dialog"] button[type="submit"]')].find(b => b.textContent.includes("Confirmar cierre"))`
  );
  await page.waitFor(
    `document.body.innerText.includes("Caja cerrada y cuadre guardado")`,
    "caja cerrada"
  );
  const closedSession = await prisma.cashSession.findFirst({
    where: { closedAt: { not: null } },
    orderBy: { closedAt: "desc" },
    include: { denominations: true },
  });
  const sumCup = closedSession?.denominations
    .filter((d) => d.currency === "CUP")
    .reduce((acc, d) => acc + d.denomination * d.quantity, 0);
  const sumUsd = closedSession?.denominations
    .filter((d) => d.currency === "USD")
    .reduce((acc, d) => acc + d.denomination * d.quantity, 0);
  check(
    "Cierre guarda conteo por denominación y cuadra totales",
    Boolean(closedSession && closedSession.denominations.length > 0) &&
      prefilled.count >= 16 &&
      Math.abs(Number(closedSession.countedCUP) - (sumCup ?? 0)) < 0.011 &&
      Math.abs(Number(closedSession.countedUSD) - (sumUsd ?? 0)) < 0.011,
    closedSession
      ? `billetes=${closedSession.denominations.length} countedCUP=${closedSession.countedCUP} sumCup=${sumCup}`
      : "sin sesión"
  );
  const summaryAfterClose = await prisma.dailySummary.findUnique({
    where: { accountId_date: { accountId: admin.accountId, date: todayKey } },
  });
  check(
    "Resumen diario registra el cierre de caja",
    (summaryAfterClose?.sessionsClosed ?? 0) >= 1 &&
      Math.abs(
        Number(summaryAfterClose?.countedCUP) -
          Number(closedSession?.countedCUP)
      ) < 0.011,
    `sessionsClosed=${summaryAfterClose?.sessionsClosed} countedCUP=${summaryAfterClose?.countedCUP}`
  );

  // Sample closed sessions in seed have denominations.
  const seededDenoms = await prisma.cashDenominationCount.count();
  check("Sesiones históricas del seed tienen denominaciones", seededDenoms > 22, `filas=${seededDenoms}`);

  // Cashier cannot access /admin and doesn't see nav link.
  const cashierPage = await openPage("/", cashierCookie);
  await cashierPage.navigate("/admin");
  await cashierPage.waitFor(`location.pathname === "/"`, "redirección de cajero");
  const cashierBody = await cashierPage.eval("document.body.innerText");
  check(
    "Cajero es redirigido de /admin y no ve el panel",
    !cashierBody.includes("Panel del propietario")
  );
  await cashierPage.close();

  // Sign-up creates a separate account and user is ADMIN of it.
  const signupPage = await openPage("/registro/", undefined);
  await signupPage.send("Network.clearBrowserCookies");
  await signupPage.navigate("/registro");
  await signupPage.waitFor(`Boolean(document.querySelector('[name="name"]'))`, "registro cargado");
  const newEmail = `duena.${Date.now()}@negocio.cu`;
  await signupPage.setValue('[name="name"]', "Dueña Nueva");
  await signupPage.setValue('[name="email"]', newEmail);
  await signupPage.setValue('[name="password"]', "Duena2026!");
  await signupPage.setValue('[name="confirmPassword"]', "Duena2026!");
  await signupPage.click(`document.querySelector('button[type="submit"]')`);
  await signupPage.waitFor(`location.pathname === "/"`, "registro exitoso");
  const me = await signupPage.eval(`fetch("/api/auth/me").then(r => r.json())`);
  const newAccount = await prisma.user.findUnique({
    where: { email: newEmail },
    include: { account: true },
  });
  check(
    "Registro crea cuenta propia y usuario ADMIN",
    me?.user?.email === newEmail &&
      me?.user?.role === "ADMIN" &&
      Boolean(newAccount?.accountId) &&
      newAccount.accountId !== admin.accountId &&
      newAccount.account.slug.length > 0,
    newAccount ? `slug=${newAccount.account?.slug}` : "sin usuario"
  );
  await signupPage.navigate("/admin");
  await signupPage.waitFor(`document.body.innerText.includes("Panel del propietario")`, "admin nueva cuenta");
  const newAdminBody = await signupPage.eval("document.body.innerText");
  check(
    "Panel admin aísla usuarios de otra cuenta",
    newAdminBody.includes(newEmail) && !newAdminBody.includes("admin@negocio.cu")
  );
  await signupPage.close();
} catch (error) {
  console.error("SMOKE ERROR:", error?.message ?? error);
  results.push({ name: "smoke execution", ok: false, detail: String(error?.message ?? error) });
} finally {
  if (page) await page.close().catch(() => {});
  chrome.kill();
  await sleep(400);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
  await prisma.$disconnect();
}
const failed = results.filter((r) => !r.ok);
console.log(`RESULT ${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
