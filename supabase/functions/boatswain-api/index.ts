import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const projectUrl = Deno.env.get("SUPABASE_URL")!;
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!projectUrl || !serviceKey) throw new Error("Supabase server credentials are unavailable");
const db = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const bucket = "boatswain-project-assets";
const allowedOrigins = new Set([
  "https://boatswaingroup.github.io",
  "https://boatswainproperties.com",
  "https://www.boatswainproperties.com",
  "https://qjhhyspzanbvyayvtsiv.supabase.co",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "capacitor://localhost",
  "http://localhost",
  "https://localhost"
]);

function response(data: unknown, status = 200, origin: string | null = null, extra: Record<string,string> = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    ...extra
  });
  if (origin && allowedOrigins.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info, x-asset-filename");
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  }
  return new Response(JSON.stringify(data), { status, headers });
}
function fail(message: string, status = 400, origin: string | null = null) {
  return response({ error: message }, status, origin);
}
async function readJson(req: Request) {
  try { return await req.json(); } catch { return null; }
}
async function currentUser(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}
async function customerFor(userId: string) {
  const { data, error } = await db.from("Customer")
    .select('id, "fullName", email, phone, role, "accountStatus", "createdAt"')
    .eq("authUserId", userId).maybeSingle();
  if (error) throw error;
  return data;
}
async function ownedProject(projectId: string, customerId: string) {
  const { data, error } = await db.from("DesignProject").select('*,estate:Estate(name),plot:Plot(plotCode,sizeSqm)')
    .eq("id", projectId).eq("customerId", customerId).maybeSingle();
  if (error) throw error;
  return data;
}
async function validDesignLocation(estateId: unknown, plotId: unknown) {
  if (plotId != null && typeof plotId !== "string") return false;
  if (estateId != null && typeof estateId !== "string") return false;
  if (plotId && !estateId) return false;
  if (estateId) {
    const { data: estate, error } = await db.from("Estate").select("id")
      .eq("id", estateId).eq("published", true).maybeSingle();
    if (error) throw error;
    if (!estate) return false;
  }
  if (plotId) {
    const { data: plot, error } = await db.from("Plot").select("id")
      .eq("id", plotId).eq("estateId", estateId).neq("status", "WITHDRAWN").maybeSingle();
    if (error) throw error;
    if (!plot) return false;
  }
  return true;
}
function validId(value: string) { return /^[A-Za-z0-9_-]{1,80}$/.test(value); }
function validDateOnly(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function safeFileName(value: string) {
  const cleaned = value.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
  return cleaned.toLowerCase().endsWith(".glb") ? cleaned : cleaned + ".glb";
}
function bytesToHex(buffer: ArrayBuffer) {
  return [...new Uint8Array(buffer)].map(v => v.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigins.has(origin)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": origin ?? "*",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-asset-filename",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    }});
  }
  if (origin && !allowedOrigins.has(origin)) return fail("Origin not allowed", 403, null);
  try {
    const url = new URL(req.url);
    const segments = url.pathname.split("/").filter(Boolean);
    const functionIndex = segments.lastIndexOf("boatswain-api");
    const path = functionIndex >= 0 ? "/" + segments.slice(functionIndex + 1).join("/") : url.pathname;
    if (req.method === "GET" && path === "/owner-setup") {
      const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Boatswain Owner Setup</title><style>body{font:16px system-ui;background:#071b12;color:#f4f7ef;display:grid;min-height:100vh;place-items:center;margin:0}.card{max-width:520px;margin:24px;padding:28px;border:1px solid #b99b32;border-radius:18px;background:#10291d}h1{color:#f2cf45}p{line-height:1.6;color:#d7e2d9}button{background:#eacb3d;color:#102015;border:0;border-radius:10px;padding:14px 20px;font-weight:700;font-size:16px;cursor:pointer}button:disabled{opacity:.6;cursor:wait}#status{margin-top:18px;overflow-wrap:anywhere}</style><main class="card"><h1>Boatswain owner setup</h1><p>This one-time action sends a secure Supabase invitation to <strong>boatswainnigltd@gmail.com</strong>. Administrator access is granted only after the recipient opens the invitation and verifies that email address.</p><p>No password is created or displayed here.</p><button id="send">Send owner invitation</button><p id="status" role="status" aria-live="polite"></p></main><script>document.getElementById("send").addEventListener("click",async()=>{const b=document.getElementById("send"),s=document.getElementById("status");b.disabled=true;s.textContent="Sending secure invitation…";try{const r=await fetch("./api/owner/invite",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:"boatswainnigltd@gmail.com"})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Invitation failed");s.textContent=d.message||"Invitation sent. Check the designated mailbox.";b.textContent="Invitation sent";}catch(e){s.textContent=e.message||"Invitation failed";b.disabled=false;}});</script></html>`;
      return new Response(html,{status:200,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"}});
    }
    if (req.method === "POST" && path === "/api/owner/invite") {
      const body = await readJson(req);
      const ownerEmail = "boatswainnigltd@gmail.com";
      if (typeof body?.email !== "string" || body.email.trim().toLowerCase() !== ownerEmail)
        return fail("This one-time invitation is restricted to the designated Boatswain owner email.", 403, origin);
      const { error: claimError } = await db.rpc("claim_boatswain_owner_invitation", { p_email: ownerEmail });
      if (claimError) {
        const detail = String(claimError.message ?? "");
        const conflict = detail.includes("already exists") || detail.includes("already been claimed");
        return fail(conflict
          ? "The owner invitation is already issued or an administrator already exists; manual review is required."
          : "Owner invitation could not be claimed. Check the owner bootstrap migration and service-role permissions.",
          conflict ? 409 : 503, origin);
      }

      const { data: invitation, error: inviteError } = await db.auth.admin.inviteUserByEmail(ownerEmail, {
        data: { full_name: "Boatswain Owner" },
        redirectTo: "https://boatswaingroup.github.io/"
      });
      if (inviteError || !invitation?.user?.id) {
        const reason = inviteError?.message ?? "Supabase returned no Auth user for the invitation";
        const { error: releaseError } = await db.rpc("fail_boatswain_owner_invitation", {
          p_email: ownerEmail, p_reason: reason.slice(0, 500)
        });
        if (releaseError) {
          return fail("Invitation delivery failed and the one-time claim could not be released. Manual reconciliation is required; do not retry.", 503, origin);
        }
        return fail("Supabase could not send the owner invitation. Check Auth email delivery and redirect settings before retrying.", 503, origin);
      }

      const { error: completeError } = await db.rpc("complete_boatswain_owner_invitation", {
        p_email: ownerEmail, p_auth_user_id: invitation.user.id
      });
      if (completeError) {
        return fail("Supabase accepted the invitation, but its status could not be confirmed. Do not retry; manual reconciliation is required.", 503, origin);
      }
      return response({ invited: true, email: ownerEmail, message: "Owner invitation sent. ADMIN access is granted only after this email is verified." }, 202, origin);
    }
    if (req.method === "POST" && path === "/api/developer/invite") {
      const body = await readJson(req);
      const developerEmail = "demtaiwo1@gmail.com";
      if (typeof body?.email !== "string" || body.email.trim().toLowerCase() !== developerEmail)
        return fail("This invitation is restricted to the designated Boatswain developer email.", 403, origin);
      const { data: existingProfile, error: profileError } = await db.from("Customer")
        .select("id, role").eq("email", developerEmail).maybeSingle();
      if (profileError) throw profileError;
      if (existingProfile) return fail("A developer/customer profile already exists for this email. Manual review is required.", 409, origin);
      const { error: inviteError } = await db.auth.admin.inviteUserByEmail(developerEmail, {
        data: { full_name: "Boatswain Developer" },
        redirectTo: "https://boatswaingroup.github.io/"
      });
      if (inviteError) return fail("Supabase could not send the developer invitation. Check Auth email delivery and redirect settings.", 503, origin);
      return response({ invited: true, email: developerEmail, message: "Developer invitation sent. DEVELOPER access is granted only after this email is verified." }, 202, origin);
    }
    if (req.method === "GET" && (path === "/health" || path === "/ready")) {
      const { error } = await db.from("Estate").select("id", { head: true, count: "exact" }).limit(1);
      if (error) return fail("Database readiness check failed", 503, origin);
      return response({ ok: true, service: "boatswain-api", database: "connected" }, 200, origin);
    }
    if (req.method === "GET" && path === "/api/estates") {
      const { data, error } = await db.from("Estate")
        .select('id,name,slug,location,description,published,createdAt')
        .eq("published", true).order("name");
      if (error) throw error;
      return response({ estates: data ?? [] }, 200, origin);
    }
    const plotsMatch = path.match(/^\/api\/estates\/([^/]+)\/plots$/);
    if (req.method === "GET" && plotsMatch) {
      const slug = decodeURIComponent(plotsMatch[1]);
      const { data: estate, error: estateError } = await db.from("Estate")
        .select("id,name,location,slug").eq("slug", slug).eq("published", true).maybeSingle();
      if (estateError) throw estateError;
      if (!estate) return fail("Estate not found", 404, origin);
      const { data: plots, error } = await db.from("Plot")
        .select('id,"plotCode","sizeSqm","priceKobo",status,"worldX","worldZ","worldRotation","spatialReference","spatialVerified","spatialVerifiedAt"')
        .eq("estateId", estate.id).eq("status", "AVAILABLE").order("plotCode");
      if (error) throw error;
      return response({ estate, plots: plots ?? [] }, 200, origin);
    }


    if (req.method === "POST" && path === "/api/enquiries") {
      const body = await readJson(req);
      const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : (typeof body?.name === "string" ? body.name.trim() : "");
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
      const interest = typeof body?.interest === "string" ? body.interest.trim() : "";
      const message = typeof body?.message === "string" ? body.message.trim() : "";
      if (fullName.length < 2 || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
          phone.length < 7 || phone.length > 24 || interest.length < 2 || interest.length > 100 ||
          message.length < 5 || message.length > 3000 || body?.contactConsent !== true) {
        return fail("Enter valid contact details and agree to be contacted",400,origin);
      }
      const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown").trim();
      const rateKey = bytesToHex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip+":"+serviceKey)));
      const {data:allowed,error:limitError}=await db.rpc("consume_boatswain_enquiry_limit",{p_key_hash:rateKey});
      if(limitError) throw limitError;
      if(!allowed) return fail("Too many enquiries from this connection. Please try again later.",429,origin);
      const {error:insertError}=await db.from("Enquiry").insert({
        id:crypto.randomUUID(),fullName,email,phone,interest,message,contactConsent:true,customerId:null
      });
      if(insertError) throw insertError;
      return response({received:true,message:"Your enquiry has been received by Boatswain."},201,origin);
    }

    const user = await currentUser(req);
    const protectedRoute = path.startsWith("/api/me") || path.startsWith("/api/staff") || path.startsWith("/api/plots/");
    if (protectedRoute && !user) return fail("A valid Boatswain sign-in is required", 401, origin);
    let customer = null;
    if (user) {
      customer = await customerFor(user.id);
      if (!customer) return fail("Customer profile is still being prepared. Please try again shortly.", 403, origin);
    }

    // Account approval is enforced server-side for all customer actions that
    // create or mutate reservations, cloud designs, stored assets or enrolments.
    const customerMutation =
      (req.method === "POST" && (
        /^\/api\/plots\/[^/]+\/reservations$/.test(path) ||
        path === "/api/me/design-projects" ||
        /^\/api\/me\/design-projects\/[^/]+\/assets$/.test(path) ||
        /^\/api\/me\/design-projects\/[^/]+\/estimates$/.test(path) ||
        path === "/api/me/academy/enrollments" ||
        /^\/api\/me\/academy\/enrollments\/[^/]+\/lessons\/[^/]+\/complete$/.test(path) ||
        path === "/api/me/farm/trades" ||
        path === "/api/me/farm/care-plans"
      )) ||
      (req.method === "PUT" && /^\/api\/me\/design-projects\/[^/]+$/.test(path)) ||
      (req.method === "DELETE" && /^\/api\/me\/design-projects\/[^/]+\/assets\/[^/]+$/.test(path));
    if (customerMutation && (customer?.role !== "CUSTOMER" || customer?.accountStatus !== "ACTIVE")) {
      return fail("Your Boatswain customer account must be approved and active before you can reserve plots, save cloud designs, or enrol in courses.", 403, origin);
    }

    if (req.method === "GET" && path === "/api/me") {
      return response({ customer }, 200, origin);
    }
    if (req.method === "GET" && path === "/api/me/virtual-account") {
      const {data,error}=await db.from("VirtualAccount")
        .select('id,accountName,bankName,accountNumber,currency,status,createdAt')
        .eq("customerId",customer!.id).in("status",["ACTIVE","PENDING"]).order("createdAt",{ascending:false}).limit(1);
      if(error)throw error;
      const account=data?.[0]??null;
      if(!account||account.status!=="ACTIVE"){
        return response({
          virtualAccount:account?{status:account.status,currency:account.currency}:null,
          available:false,
          message:"A dedicated bank account is not available yet. Do not transfer funds until official account details appear here."
        },200,origin);
      }
      return response({virtualAccount:account,available:true},200,origin);
    }
    if (req.method === "GET" && path === "/api/me/wallet") {
      const [{ data: balanceKobo, error: balanceError }, { data: entries, error: entriesError }] = await Promise.all([
        db.rpc("get_customer_wallet_balance", { p_customer_id: customer!.id }),
        db.from("LedgerEntry")
          .select('id,direction,entryType,amountKobo,currency,reference,description,createdAt')
          .eq("customerId", customer!.id).eq("currency", "NGN")
          .order("createdAt", { ascending: false }).order("id", { ascending: false }).limit(101)
      ]);
      if (balanceError) throw balanceError;
      if (entriesError) throw entriesError;
      const recentEntries = entries ?? [];
      return response({
        currency: "NGN",
        balanceKobo: String(balanceKobo ?? "0"),
        entries: recentEntries.slice(0, 100),
        hasMore: recentEntries.length > 100
      }, 200, origin);
    }
    if (req.method === "GET" && path === "/api/me/farm") {
      const [{data:assets,error:assetError},{data:balances,error:balanceError},
        {data:quotes,error:quoteError},{data:holdings,error:holdingError},
        {data:carePlans,error:careError},{data:trades,error:tradeError},{data:saleRequests,error:saleRequestError}] = await Promise.all([
        db.from("FarmAsset").select('id,code,displayName,category,unit,active')
          .eq("active",true).in("category",["LIVESTOCK","POULTRY","AQUACULTURE"]).order("displayName"),
        db.from("FarmInventoryBalance").select('assetId,onHandQuantity,lastMovementAt'),
        db.from("FarmMarketQuote").select('id,assetId,unitPriceKobo,currency,sourceName,observedAt,indicative').eq("currency","NGN").order("observedAt",{ascending:false}).limit(500),
        db.from("FarmCustomerHoldingBalance").select('assetId,quantity').eq("customerId",customer!.id),
        db.from("FarmCarePlan").select('id,assetId,title,startDate,months,plannedQuantity,monthlyCostKobo,currency,notes,createdAt,costs:FarmCareCost(id,periodStart,description,quantity,unitCostKobo,actualCostKobo,serviceReference)').eq("customerId",customer!.id).order("createdAt",{ascending:false}).limit(100),
        db.from("FarmCustomerTrade").select('id,assetId,side,quantity,unitPriceKobo,totalKobo,createdAt,asset:FarmAsset(displayName,unit)').eq("customerId",customer!.id).order("createdAt",{ascending:false}).limit(100),
        db.from("FarmCustomerSaleRequest").select('id,assetId,quantity,status,createdAt,reviewedAt,reviewReason').eq("customerId",customer!.id).order("createdAt",{ascending:false}).limit(100)
      ]);
      if(assetError)throw assetError;if(balanceError)throw balanceError;if(quoteError)throw quoteError;
      if(holdingError)throw holdingError;if(careError)throw careError;if(tradeError)throw tradeError;if(saleRequestError)throw saleRequestError;
      const balanceByAsset=new Map((balances??[]).map((item:any)=>[item.assetId,item]));
      const holdingByAsset=new Map((holdings??[]).map((item:any)=>[item.assetId,item]));
      const pendingSaleByAsset=new Map<string,number>();
      const now=Date.now();
      for(const request of saleRequests??[])if(request.status==="PENDING_INSPECTION"&&new Date(request.createdAt).getTime()>now-24*60*60*1000)
        pendingSaleByAsset.set(request.assetId,(pendingSaleByAsset.get(request.assetId)??0)+Number(request.quantity));
      const latestQuoteByAsset=new Map<string,any>();
      for(const quote of quotes??[])if(!latestQuoteByAsset.has(quote.assetId))latestQuoteByAsset.set(quote.assetId,quote);
      const farmAssets=(assets??[]).map((asset:any)=>{
        const quote=latestQuoteByAsset.get(asset.id)??null;
        const executable=!!quote&&!quote.indicative&&new Date(quote.observedAt).getTime()<=now&&
          new Date(quote.observedAt).getTime()>=now-24*60*60*1000&&Number(quote.unitPriceKobo)>0;
        const owned=Number(holdingByAsset.get(asset.id)?.quantity??0);
        const pending=pendingSaleByAsset.get(asset.id)??0;
        return {...asset,operationalStock:balanceByAsset.get(asset.id)?.onHandQuantity??"0",
          customerOwned:String(owned),pendingSaleQuantity:String(pending),availableToSell:String(Math.max(0,owned-pending)),
          quote:quote?{...quote,executable}:null};
      });
      const customerSaleRequests=(saleRequests??[]).map((request:any)=>({
        ...request,status:request.status==="PENDING_INSPECTION"&&new Date(request.createdAt).getTime()<now-24*60*60*1000
          ?"EXPIRED":request.status
      }));
      return response({assets:farmAssets,carePlans:carePlans??[],trades:trades??[],saleRequests:customerSaleRequests,
        message:"Stock is the received operational inventory ledger. Buys settle immediately from wallet funds; customer resales remain pending until physical inspection and staff acceptance. Sale requests and approved prices expire after 24 hours."},200,origin);
    }
    if(req.method==="POST"&&path==="/api/me/farm/trades"){
      const body=await readJson(req),quantity=Number(body?.quantity);
      const side=typeof body?.side==="string"?body.side.toUpperCase():"";
      const idempotencyKey=typeof body?.idempotencyKey==="string"?body.idempotencyKey.trim():"";
      if(!body||!validId(body.assetId)||!validId(body.quoteId)||!["BUY","SELL"].includes(side)||
        !Number.isFinite(quantity)||quantity<=0||quantity>1000000||
        idempotencyKey.length<12||idempotencyKey.length>120)
        return fail("Provide an asset, BUY or SELL side, positive quantity and unique idempotency key",400,origin);
      if(side==="SELL"){
        const {data,error}=await db.rpc("request_customer_farm_sale",{
          p_customer_id:customer!.id,p_asset_id:body.assetId,p_quantity:quantity,p_idempotency_key:idempotencyKey,p_quote_id:body.quoteId
        });
        if(error)return fail("Sale request could not be submitted. Confirm your owned quantity and approved market price.",409,origin);
        return response({saleRequest:data,message:"Sale request submitted for physical inspection. No stock has been received and no wallet credit has been posted yet."},202,origin);
      }
      const {data,error}=await db.rpc("execute_customer_farm_trade",{
        p_customer_id:customer!.id,p_asset_id:body.assetId,p_side:side,
        p_quantity:quantity,p_idempotency_key:idempotencyKey,p_quote_id:body.quoteId
      });
      if(error){
        const message=String(error.message??"Farm trade could not be completed");
        const conflict=/insufficient|stock|own enough|approved executable|already used|available quantity|owned quantity/i.test(message);
        return fail(conflict?message:"Farm trade could not be completed. Please refresh availability and try again.",conflict?409:400,origin);
      }
      return response({trade:data,message:"Farm purchase completed. Operational inventory, customer ownership and your NGN wallet ledger were updated atomically."},201,origin);
    }
    if(req.method==="POST"&&path==="/api/me/farm/care-plans"){
      const body=await readJson(req),quantity=Number(body?.plannedQuantity);
      if(!body||!validId(body.assetId)||typeof body.title!=="string"||body.title.trim().length<3||
        body.title.length>160||!validDateOnly(body.startDate)||
        !Number.isFinite(quantity)||quantity<=0||quantity>1000000||
        !Array.isArray(body.costItems)||body.costItems.length<1||body.costItems.length>50)
        return fail("Provide an owned livestock asset, title, start date, quantity and 1–50 monthly care cost lines",400,origin);
      const costItems=[];
      for(const item of body.costItems){
        const lineQuantity=Number(item?.quantity),unitCost=Number(item?.unitCostKobo);
        if(!item||typeof item.description!=="string"||item.description.trim().length<2||item.description.length>160||
          !Number.isFinite(lineQuantity)||lineQuantity<=0||lineQuantity>1000000||
          !Number.isSafeInteger(unitCost)||unitCost<0)
          return fail("Each care cost needs a description, positive quantity and non-negative unit cost in kobo",400,origin);
        costItems.push({description:item.description.trim(),quantity:lineQuantity,unitCostKobo:unitCost});
      }
      const {data,error}=await db.rpc("create_customer_farm_care_plan",{
        p_customer_id:customer!.id,p_asset_id:body.assetId,p_title:body.title.trim(),
        p_start_date:body.startDate,p_planned_quantity:quantity,
        p_notes:typeof body.notes==="string"?body.notes.slice(0,2000):"",p_cost_items:costItems
      });
      if(error)return fail("Care plan could not be saved. Confirm that you own the selected livestock quantity.",409,origin);
      return response({plan:data,message:"Four-month care budget saved against your owned livestock. Planned costs are not proof of delivered services."},201,origin);
    }
    if (req.method === "GET" && path === "/api/me/farm-world/interactions") {
      const requested = Number(url.searchParams.get("limit") ?? 30);
      const limit = Number.isInteger(requested) ? Math.max(1, Math.min(100, requested)) : 30;
      const { data, error } = await db.from("FarmWorldInteraction")
        .select('id,animalReference,animalType,actionType,worldArea,details,createdAt')
        .eq("customerId", customer!.id).order("createdAt", { ascending: false }).limit(limit);
      if (error) throw error;
      return response({ interactions: data ?? [] }, 200, origin);
    }
    if (req.method === "POST" && path === "/api/me/farm-world/interactions") {
      const body = await readJson(req);
      const animalTypes = new Set(["COW","CHICKEN","HORSE","FISH"]);
      const actionTypes = new Set(["FEED","WATER","INSPECT","PET"]);
      const animalReference = typeof body?.animalReference === "string" ? body.animalReference.trim() : "";
      const animalType = typeof body?.animalType === "string" ? body.animalType.toUpperCase() : "";
      const actionType = typeof body?.actionType === "string" ? body.actionType.toUpperCase() : "";
      if (!/^(cow|chicken|horse|fish)-[1-9][0-9]{0,3}$/i.test(animalReference) ||
          !animalTypes.has(animalType) || !actionTypes.has(actionType)) {
        return fail("Choose a valid demonstration animal and interaction.",400,origin);
      }
      const worldArea = animalType === "FISH" ? "AQUACULTURE" : animalType === "COW" || animalType === "HORSE" ? "LIVESTOCK" : "FARM";
      const since = new Date(Date.now() - 60_000).toISOString();
      const { count, error: rateError } = await db.from("FarmWorldInteraction")
        .select("id", { count: "exact", head: true }).eq("customerId", customer!.id).gte("createdAt", since);
      if (rateError) throw rateError;
      if ((count ?? 0) >= 30) return fail("You have reached the 3D interaction limit for this minute. Please pause and try again.",429,origin);
      const { data, error } = await db.from("FarmWorldInteraction").insert({
        id: crypto.randomUUID(), customerId: customer!.id, animalReference, animalType,
        actionType, worldArea, details: { source: "estate-3d", mode: "interactive-demonstration" }
      }).select('id,animalReference,animalType,actionType,worldArea,details,createdAt').single();
      if (error) throw error;
      return response({ interaction: data, message: "Your 3D farm-world interaction has been saved to your account history. It does not change operational livestock records." },201,origin);
    }
    if (req.method === "GET" && path === "/api/me/reservations") {
      const { data, error } = await db.from("Reservation")
        .select('id,status,expiresAt,createdAt,plot:Plot(plotCode,sizeSqm,priceKobo,estate:Estate(name,location))')
        .eq("customerId", customer!.id).order("createdAt", { ascending: false }).limit(100);
      if (error) throw error;
      return response({ reservations: data ?? [] }, 200, origin);
    }
    if (req.method === "GET" && path === "/api/me/payment-plans") {
      const { data: plans, error } = await db.from("PaymentPlan")
        .select('id,currency,totalPriceKobo,depositDueKobo,installmentCount,intervalDays,status,createdAt,reservation:Reservation(id,status,plot:Plot(plotCode,sizeSqm,estate:Estate(name,location))),installments:Installment(id,sequenceNumber,amountKobo,dueAt,status,paidAt)')
        .eq("customerId", customer!.id).order("createdAt", { ascending: false });
      if (error) throw error;
      const { data: ledger, error: ledgerError } = await db.from("LedgerEntry")
        .select('id,paymentPlanId,direction,entryType,amountKobo,currency,reference,description,createdAt')
        .eq("customerId", customer!.id).order("createdAt", { ascending: false }).limit(200);
      if (ledgerError) throw ledgerError;
      const plansWithLedger = (plans ?? []).map((plan: any) => ({
        ...plan, ledgerEntries: (ledger ?? []).filter((entry: any) => entry.paymentPlanId === plan.id)
      }));
      return response({ paymentPlans: plansWithLedger }, 200, origin);
    }
    if (req.method === "GET" && path === "/api/me/design-projects") {
      const { data, error } = await db.from("DesignProject")
        .select('id,title,description,status,estateId,plotId,createdAt,updatedAt,estate:Estate(name),plot:Plot(plotCode,sizeSqm),versions:DesignVersion(id,versionNumber,createdAt),assets:DesignAsset(id)')
        .eq("customerId", customer!.id).order("updatedAt", { ascending: false });
      if (error) throw error;
      const projects=(data??[]).map((project:any)=>({...project,_count:{versions:project.versions?.length??0,assets:project.assets?.length??0}}));
      return response({ projects }, 200, origin);
    }
    if (req.method === "POST" && path === "/api/me/design-projects") {
      const body = await readJson(req);
      if (!body || typeof body.title !== "string" || body.title.trim().length < 2 || body.title.length > 160)
        return fail("A project title between 2 and 160 characters is required", 400, origin);
      if(body.document&&typeof body.document==="object"&&!Array.isArray(body.document)){
        const refs=Array.isArray(body.document.assetRefs)?body.document.assetRefs:[];
        if(refs.length>40||refs.some((id:unknown)=>typeof id!=="string"))return fail("Invalid design asset references",400,origin);
        if(refs.length>0)return fail("Upload project assets before referencing them in the first saved version",400,origin);
      }
      if (!await validDesignLocation(body.estateId ?? null, body.plotId ?? null))
        return fail("Choose a published estate and a plot belonging to that estate.",400,origin);
      const projectId=crypto.randomUUID();
      const { data, error } = await db.from("DesignProject").insert({
        id: projectId, customerId: customer!.id, title: body.title.trim(),
        description: typeof body.description === "string" ? body.description.slice(0, 3000) : "",
        estateId: body.estateId ?? null, plotId: body.plotId ?? null
      }).select("id,title,description,status,estateId,plotId,createdAt,updatedAt").single();
      if (error) throw error;
      let version=null;
      if(body.document&&typeof body.document==="object"&&!Array.isArray(body.document)){
        const {data:createdVersion,error:versionError}=await db.from("DesignVersion").insert({
          id:crypto.randomUUID(),projectId,versionNumber:1,document:body.document
        }).select("id,versionNumber,document,createdAt").single();
        if(versionError) throw versionError;
        version=createdVersion;
      }
      return response({ project:{...data,versions:version?[version]:[]}, version, versionNumber:version?.versionNumber??null }, 201, origin);
    }
    const projectMatch = path.match(/^\/api\/me\/design-projects\/([^/]+)$/);
    if (projectMatch && ["GET", "PUT"].includes(req.method)) {
      const projectId = decodeURIComponent(projectMatch[1]);
      if (!validId(projectId)) return fail("Invalid project reference", 400, origin);
      const project = await ownedProject(projectId, customer!.id);
      if (!project) return fail("Design project not found", 404, origin);
      if (req.method === "GET") {
        const { data: versions, error } = await db.from("DesignVersion")
          .select("id,versionNumber,document,createdAt").eq("projectId", projectId)
          .order("versionNumber", { ascending: false }).limit(1);
        if (error) throw error;
        return response({ project:{...project,versions:versions??[]}, version: versions?.[0] ?? null }, 200, origin);
      }
      const body = await readJson(req);
      if (!body || typeof body.document !== "object" || body.document === null)
        return fail("A valid design document is required", 400, origin);
      const nextEstateId = body.estateId !== undefined ? body.estateId : project.estateId;
      const nextPlotId = body.plotId !== undefined ? body.plotId : project.plotId;
      if (!await validDesignLocation(nextEstateId, nextPlotId))
        return fail("Choose a published estate and a plot belonging to that estate.",400,origin);
      const refs = Array.isArray(body.document.assetRefs) ? body.document.assetRefs : [];
      if (refs.length > 0) {
        if (refs.length > 40 || refs.some((id: unknown) => typeof id !== "string")) return fail("Invalid design asset references", 400, origin);
        const { data: assets, error: assetError } = await db.from("DesignAsset")
          .select("id").eq("projectId", projectId).in("id", refs);
        if (assetError) throw assetError;
        if ((assets ?? []).length !== new Set(refs).size) return fail("Design document references an asset outside this project", 403, origin);
      }
      const { data: latest, error: latestError } = await db.from("DesignVersion")
        .select("versionNumber").eq("projectId", projectId).order("versionNumber", { ascending: false }).limit(1);
      if (latestError) throw latestError;
      const nextVersion = (latest?.[0]?.versionNumber ?? 0) + 1;
      const { data: version, error: versionError } = await db.from("DesignVersion").insert({
        id: crypto.randomUUID(), projectId, versionNumber: nextVersion, document: body.document
      }).select("id,versionNumber,createdAt").single();
      if (versionError) throw versionError;
      const updates: Record<string, unknown> = { updatedAt: new Date().toISOString(), estateId: nextEstateId ?? null, plotId: nextPlotId ?? null };
      if (typeof body.title === "string" && body.title.trim().length >= 2) updates.title = body.title.trim().slice(0,160);
      if (typeof body.description === "string") updates.description = body.description.slice(0,3000);
      const { error: updateError } = await db.from("DesignProject").update(updates).eq("id", projectId).eq("customerId", customer!.id);
      if (updateError) throw updateError;
      return response({ version, versionNumber:version.versionNumber, saved: true }, 200, origin);
    }
    const assetsMatch = path.match(/^\/api\/me\/design-projects\/([^/]+)\/assets$/);
    if (assetsMatch && ["GET","POST"].includes(req.method)) {
      const projectId = decodeURIComponent(assetsMatch[1]);
      if (!validId(projectId)) return fail("Invalid project reference",400,origin);
      if (!await ownedProject(projectId,customer!.id)) return fail("Design project not found",404,origin);
      if (req.method === "GET") {
        const {data,error}=await db.from("DesignAsset").select('id,fileName,mimeType,byteSize,checksum,createdAt').eq("projectId",projectId).order("createdAt");
        if(error) throw error;
        return response({assets:data??[]},200,origin);
      }
      const length=Number(req.headers.get("content-length")??0);
      if(length>15*1024*1024) return fail("Each GLB asset is limited to 15 MB",413,origin);
      const bytes=new Uint8Array(await req.arrayBuffer());
      if(bytes.byteLength<12||bytes.byteLength>15*1024*1024||String.fromCharCode(...bytes.slice(0,4))!=="glTF")
        return fail("Upload a valid binary glTF (.glb) file no larger than 15 MB",400,origin);
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      if(view.getUint32(4,true)!==2||view.getUint32(8,true)!==bytes.byteLength)
        return fail("The GLB header or declared file length is invalid",400,origin);
      const checksum=bytesToHex(await crypto.subtle.digest("SHA-256",bytes));
      const {data:existing,error:existingError}=await db.from("DesignAsset").select('id,fileName,mimeType,byteSize,checksum,createdAt').eq("projectId",projectId).eq("checksum",checksum).maybeSingle();
      if(existingError) throw existingError;
      if(existing) return response({asset:existing,duplicate:true},200,origin);
      const {data:usage,error:usageError}=await db.from("DesignAsset").select("id,byteSize").eq("projectId",projectId);
      if(usageError) throw usageError;
      const total=(usage??[]).reduce((sum,item)=>sum+item.byteSize,0);
      if((usage??[]).length>=40||total+bytes.byteLength>100*1024*1024) return fail("This project has reached its asset storage limit",413,origin);
      const assetId=crypto.randomUUID();
      const fileName=safeFileName(req.headers.get("x-asset-filename")??req.headers.get("x-file-name")??"imported-model.glb");
      const storagePath=projectId+"/"+assetId+".glb";
      const {error:uploadError}=await db.storage.from(bucket).upload(storagePath,bytes,{contentType:"model/gltf-binary",upsert:false});
      if(uploadError) throw uploadError;
      const {data:asset,error:insertError}=await db.from("DesignAsset").insert({
        id:assetId,projectId,fileName,mimeType:"model/gltf-binary",byteSize:bytes.byteLength,checksum,storagePath,data:null
      }).select('id,fileName,mimeType,byteSize,checksum,createdAt').single();
      if(insertError) { await db.storage.from(bucket).remove([storagePath]); throw insertError; }
      return response({asset},201,origin);
    }
    const contentMatch=path.match(/^\/api\/me\/design-projects\/([^/]+)\/assets\/([^/]+)\/content$/);
    if(contentMatch && req.method==="GET"){
      const [,projectId,assetId]=contentMatch;
      const project=await ownedProject(projectId,customer!.id);
      if(!project) return fail("Design project not found",404,origin);
      const {data:asset,error}=await db.from("DesignAsset").select("storagePath,fileName,mimeType").eq("id",assetId).eq("projectId",projectId).maybeSingle();
      if(error) throw error;
      if(!asset?.storagePath) return fail("Asset not found",404,origin);
      const {data:blob,error:downloadError}=await db.storage.from(bucket).download(asset.storagePath);
      if(downloadError||!blob) return fail("Asset content is unavailable",404,origin);
      return new Response(await blob.arrayBuffer(),{status:200,headers:{
        "Content-Type":asset.mimeType,"Content-Disposition":'attachment; filename="'+asset.fileName.replace(/["\\r\\n]/g,"_")+'"',
        "Cache-Control":"private, no-store","Access-Control-Allow-Origin":origin??"*","Vary":"Origin"
      }});
    }
    const deleteMatch=path.match(/^\/api\/me\/design-projects\/([^/]+)\/assets\/([^/]+)$/);
    if(deleteMatch && req.method==="DELETE"){
      const [,projectId,assetId]=deleteMatch;
      if(!await ownedProject(projectId,customer!.id)) return fail("Design project not found",404,origin);
      const {data:asset,error}=await db.from("DesignAsset").select("storagePath").eq("id",assetId).eq("projectId",projectId).maybeSingle();
      if(error) throw error;
      if(!asset) return fail("Asset not found",404,origin);
      const {error:removeError}=await db.from("DesignAsset").delete().eq("id",assetId).eq("projectId",projectId);
      if(removeError) throw removeError;
      if(asset.storagePath) await db.storage.from(bucket).remove([asset.storagePath]);
      return response({deleted:true},200,origin);
    }
    const staffRoute = path === "/api/staff" || path.startsWith("/api/staff/");
    const farmStaffRoute=path.startsWith("/api/staff/farm/");
    const activeStaff=customer?.accountStatus==="ACTIVE"&&["ADMIN","SALES","FINANCE"].includes(customer?.role);
    const financeStaffRoute=path.startsWith("/api/staff/finance/");
    const staffEnquiryRoute=path==="/api/staff/enquiries"&&req.method==="GET";
    const workforceRoute=path.startsWith("/api/staff/workers")||path.startsWith("/api/staff/assignments")||path.startsWith("/api/staff/timesheets");
    const academyStaffRoute=path.startsWith("/api/staff/academy/");
    if (staffRoute && (!activeStaff || (farmStaffRoute && customer?.role!=="ADMIN") || (customer?.role!=="ADMIN" && !(customer?.role==="FINANCE"&&(financeStaffRoute||staffEnquiryRoute||workforceRoute||academyStaffRoute)) && !(customer?.role==="SALES"&&staffEnquiryRoute)))) {
      return fail("An active authorized staff account with the required department permission is required",403,origin);
    }
    // Workforce and Academy endpoints use the service-role client only after
    // the signed-in customer profile and active staff role have been checked.
    const adminOnly = customer?.accountStatus === "ACTIVE" && customer?.role === "ADMIN";
    const workerIdMatch = path.match(/^\/api\/staff\/workers\/([^/]+)$/);
    const workerStatusMatch = path.match(/^\/api\/staff\/workers\/([^/]+)\/status$/);
    const workerAuditMatch = path.match(/^\/api\/staff\/workers\/([^/]+)\/audit$/);
    const workerAssignmentMatch = path.match(/^\/api\/staff\/workers\/([^/]+)\/assignments$/);
    const workerTimesheetMatch = path.match(/^\/api\/staff\/workers\/([^/]+)\/timesheets$/);
    if (req.method === "GET" && path === "/api/staff/workers") {
      let query = db.from("Worker").select("*").order("department").order("fullName");
      const department = url.searchParams.get("department");
      const status = url.searchParams.get("status");
      const search = (url.searchParams.get("search") ?? "").replace(/[,%()]/g, "").slice(0, 80);
      if (department && ["CONSTRUCTION","FARM","LIVESTOCK","GREENERY","HOTELS","OFFICES","FEED_MILL","ARTISAN","OTHER"].includes(department)) query = query.eq("department", department);
      if (status && ["ACTIVE","INACTIVE","SUSPENDED","OFFBOARDED"].includes(status)) query = query.eq("status", status);
      if (search) query = query.or("fullName.ilike.%" + search + "%,jobTitle.ilike.%" + search + "%,site.ilike.%" + search + "%");
      const {data:workers,error}=await query.limit(500);
      if(error)throw error;
      const ids=(workers??[]).map((item:any)=>item.id);
      let assignments:any[]=[];
      let timesheets:any[]=[];
      if(ids.length){
        const [{data:a,error:ae},{data:t,error:te}]=await Promise.all([
          db.from("WorkAssignment").select("*").in("workerId",ids).in("status",["PLANNED","ACTIVE"]).order("startsAt").limit(1000),
          db.from("Timesheet").select("workerId").in("workerId",ids).limit(2000)
        ]);
        if(ae)throw ae;if(te)throw te;assignments=a??[];timesheets=t??[];
      }
      return response({workers:(workers??[]).map((worker:any)=>{
        const current=assignments.filter((item:any)=>item.workerId===worker.id);
        return {...worker,assignments:current.slice(0,5),_count:{assignments:current.length,timesheets:timesheets.filter((item:any)=>item.workerId===worker.id).length}};
      })},200,origin);
    }
    if(req.method==="POST"&&path==="/api/staff/workers"){
      if(!adminOnly)return fail("Administrator access required",403,origin);
      const body=await readJson(req);
      const workerTypes=["EMPLOYEE","CONTRACTOR","DAILY_LABOURER"];
      const departments=["CONSTRUCTION","FARM","LIVESTOCK","GREENERY","HOTELS","OFFICES","FEED_MILL","ARTISAN","OTHER"];
      if(!body||typeof body.fullName!=="string"||body.fullName.trim().length<2||!workerTypes.includes(body.workerType)||!departments.includes(body.department)||typeof body.jobTitle!=="string"||body.jobTitle.trim().length<2||typeof body.site!=="string"||body.site.trim().length<2)
        return fail("Enter a valid name, worker type, department, job title and site",400,origin);
      if(body.email&&(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)||body.email.length>254))return fail("Enter a valid worker email address",400,origin);
      if(body.phone&&String(body.phone).length>24)return fail("Worker phone number is too long",400,origin);
      const id=crypto.randomUUID();
      const row={id,fullName:body.fullName.trim(),email:body.email||null,phone:body.phone||null,workerType:body.workerType,department:body.department,jobTitle:body.jobTitle.trim(),site:body.site.trim(),supervisorName:typeof body.supervisorName==="string"?body.supervisorName.trim():null,birthday:body.birthday||null,emailOptIn:body.emailOptIn===true,whatsappOptIn:body.whatsappOptIn===true,status:"ACTIVE",createdById:customer!.id};
      const {data:worker,error}=await db.from("Worker").insert(row).select("*").single();
      if(error)throw error;
      const {error:auditError}=await db.from("WorkerAuditEvent").insert({id:crypto.randomUUID(),workerId:id,actorId:customer!.id,action:"WORKER_CREATED",details:{workerType:row.workerType,department:row.department,site:row.site}});
      if(auditError){await db.from("Worker").delete().eq("id",id);throw auditError;}
      return response({worker},201,origin);
    }
    if(req.method==="PATCH"&&workerStatusMatch){
      if(!adminOnly)return fail("Administrator access required",403,origin);
      const body=await readJson(req),allowed=["ACTIVE","INACTIVE","SUSPENDED","OFFBOARDED"];
      if(!body||!allowed.includes(body.status))return fail("Invalid worker status",400,origin);
      const id=decodeURIComponent(workerStatusMatch[1]);
      const {data:existing,error:lookupError}=await db.from("Worker").select("id,status").eq("id",id).maybeSingle();
      if(lookupError)throw lookupError;if(!existing)return fail("Worker not found",404,origin);
      const {data:worker,error}=await db.from("Worker").update({status:body.status,updatedAt:new Date().toISOString()}).eq("id",id).select("*").single();
      if(error)throw error;
      const {error:auditError}=await db.from("WorkerAuditEvent").insert({id:crypto.randomUUID(),workerId:id,actorId:customer!.id,action:"WORKER_STATUS_CHANGED",details:{from:existing.status,to:worker.status}});
      if(auditError)throw auditError;
      return response({worker},200,origin);
    }
    if(req.method==="GET"&&workerAuditMatch){
      const id=decodeURIComponent(workerAuditMatch[1]);
      const {data:events,error}=await db.from("WorkerAuditEvent").select("*").eq("workerId",id).order("createdAt",{ascending:false}).limit(100);
      if(error)throw error;
      const actorIds=[...new Set((events??[]).map((item:any)=>item.actorId))];
      const {data:actors,error:actorError}=actorIds.length?await db.from("Customer").select('id,"fullName",role').in("id",actorIds):{data:[],error:null};
      if(actorError)throw actorError;const actorMap=new Map((actors??[]).map((item:any)=>[item.id,item]));
      return response({events:(events??[]).map((item:any)=>({...item,actor:actorMap.get(item.actorId)??null}))},200,origin);
    }
    if(req.method==="POST"&&workerAssignmentMatch){
      if(!adminOnly)return fail("Administrator access required",403,origin);
      const workerId=decodeURIComponent(workerAssignmentMatch[1]),body=await readJson(req);
      if(!body||typeof body.title!=="string"||body.title.trim().length<2||typeof body.site!=="string"||body.site.trim().length<2||typeof body.startsAt!=="string"||!Number.isFinite(Date.parse(body.startsAt))||(body.endsAt&&(!Number.isFinite(Date.parse(body.endsAt))||Date.parse(body.endsAt)<Date.parse(body.startsAt))))
        return fail("Enter a valid assignment title, site and date range",400,origin);
      const {data:worker,error:workerError}=await db.from("Worker").select("id,status").eq("id",workerId).maybeSingle();
      if(workerError)throw workerError;if(!worker||worker.status!=="ACTIVE")return fail("Active worker not found",404,origin);
      const {data:assignment,error}=await db.from("WorkAssignment").insert({id:crypto.randomUUID(),workerId,title:body.title.trim(),description:typeof body.description==="string"?body.description.slice(0,3000):"",site:body.site.trim(),startsAt:body.startsAt,endsAt:body.endsAt||null,createdById:customer!.id}).select("*").single();
      if(error)throw error;return response({assignment},201,origin);
    }
    if(req.method==="GET"&&path==="/api/staff/assignments"){
      let query=db.from("WorkAssignment").select("*").order("startsAt").limit(250);
      const status=url.searchParams.get("status");if(status&&["PLANNED","ACTIVE","COMPLETED","CANCELLED"].includes(status))query=query.eq("status",status);
      const {data:assignments,error}=await query;if(error)throw error;
      const workerIds=[...new Set((assignments??[]).map((item:any)=>item.workerId))];
      const {data:workers,error:workerError}=workerIds.length?await db.from("Worker").select("id,fullName,department,jobTitle,status").in("id",workerIds):{data:[],error:null};
      if(workerError)throw workerError;const map=new Map((workers??[]).map((item:any)=>[item.id,item]));
      return response({assignments:(assignments??[]).map((item:any)=>({...item,worker:map.get(item.workerId)??null}))},200,origin);
    }
    if(req.method==="GET"&&path==="/api/staff/timesheets"){
      let query=db.from("Timesheet").select("*").order("workDate",{ascending:false}).order("createdAt",{ascending:false}).limit(250);
      const status=url.searchParams.get("status");if(status&&["SUBMITTED","APPROVED","REJECTED"].includes(status))query=query.eq("status",status);
      const {data:timesheets,error}=await query;if(error)throw error;
      const workerIds=[...new Set((timesheets??[]).map((item:any)=>item.workerId))],customerIds=[...new Set((timesheets??[]).flatMap((item:any)=>[item.submittedByCustomerId,item.reviewedByCustomerId].filter(Boolean)))],assignmentIds=[...new Set((timesheets??[]).map((item:any)=>item.assignmentId).filter(Boolean))];
      const [{data:workers,error:we},{data:customers,error:ce},{data:assignments,error:ae}]=await Promise.all([
        workerIds.length?db.from("Worker").select("id,fullName,department,site").in("id",workerIds):Promise.resolve({data:[],error:null}),
        customerIds.length?db.from("Customer").select('id,"fullName"').in("id",customerIds):Promise.resolve({data:[],error:null}),
        assignmentIds.length?db.from("WorkAssignment").select("id,title").in("id",assignmentIds):Promise.resolve({data:[],error:null})
      ]);
      if(we)throw we;if(ce)throw ce;if(ae)throw ae;
      const wm=new Map((workers??[]).map((item:any)=>[item.id,item])),cm=new Map((customers??[]).map((item:any)=>[item.id,item])),am=new Map((assignments??[]).map((item:any)=>[item.id,item]));
      return response({timesheets:(timesheets??[]).map((item:any)=>({...item,worker:wm.get(item.workerId)??null,submittedBy:cm.get(item.submittedByCustomerId)??null,reviewedBy:cm.get(item.reviewedByCustomerId)??null,assignment:am.get(item.assignmentId)??null}))},200,origin);
    }
    if(req.method==="POST"&&workerTimesheetMatch){
      const workerId=decodeURIComponent(workerTimesheetMatch[1]),body=await readJson(req);
      if(!body||typeof body.workDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(body.workDate)||!Number.isFinite(Number(body.hours))||Number(body.hours)<=0||Number(body.hours)>24||typeof body.workSummary!=="string"||body.workSummary.trim().length<8)
        return fail("Enter a valid work date, hours and work summary",400,origin);
      const {data:worker,error:workerError}=await db.from("Worker").select("id,status").eq("id",workerId).maybeSingle();
      if(workerError)throw workerError;if(!worker||worker.status!=="ACTIVE")return fail("Active worker not found",404,origin);
      if(body.assignmentId){const {data:assignment,error}=await db.from("WorkAssignment").select("id").eq("id",body.assignmentId).eq("workerId",workerId).maybeSingle();if(error)throw error;if(!assignment)return fail("Assignment does not belong to this worker",400,origin);}
      const {data:timesheet,error}=await db.from("Timesheet").insert({id:crypto.randomUUID(),workerId,assignmentId:body.assignmentId||null,workDate:body.workDate,hours:Number(body.hours),workSummary:body.workSummary.trim(),status:"SUBMITTED",submittedByCustomerId:customer!.id}).select("*").single();
      if(error)throw error;return response({timesheet},201,origin);
    }
    const timesheetReviewMatch=path.match(/^\/api\/staff\/timesheets\/([^/]+)\/review$/);
    if(req.method==="PATCH"&&timesheetReviewMatch){
      if(!adminOnly)return fail("Administrator access required",403,origin);
      const body=await readJson(req);
      if(!body||!["APPROVED","REJECTED"].includes(body.status)||typeof body.reason!=="string"||body.reason.trim().length<8||body.reason.length>1000)return fail("A review decision and reason are required",400,origin);
      const id=decodeURIComponent(timesheetReviewMatch[1]);
      const {data:existing,error:lookupError}=await db.from("Timesheet").select("*").eq("id",id).maybeSingle();
      if(lookupError)throw lookupError;if(!existing||existing.status!=="SUBMITTED")return fail("Pending timesheet not found",404,origin);
      if(existing.submittedByCustomerId===customer!.id)return fail("A different administrator must review this timesheet",403,origin);
      const {data:timesheet,error}=await db.from("Timesheet").update({status:body.status,reviewReason:body.reason.trim(),reviewedByCustomerId:customer!.id,reviewedAt:new Date().toISOString(),updatedAt:new Date().toISOString()}).eq("id",id).eq("status","SUBMITTED").select("*").maybeSingle();
      if(error)throw error;if(!timesheet)return fail("Timesheet has already been reviewed",409,origin);
      const {error:auditError}=await db.from("WorkerAuditEvent").insert({id:crypto.randomUUID(),workerId:existing.workerId,actorId:customer!.id,action:"TIMESHEET_"+body.status,details:{timesheetId:id,reason:body.reason.trim()}});
      if(auditError)throw auditError;return response({timesheet},200,origin);
    }

    const courseDetailMatch=path.match(/^\/api\/academy\/courses\/([^/]+)$/);
    if(req.method==="GET"&&(path==="/api/academy/courses"||!!courseDetailMatch)){
      let query=db.from("AcademyCourse").select("*").eq("status","PUBLISHED").order("durationMonths").order("title");
      if(courseDetailMatch)query=query.eq("slug",decodeURIComponent(courseDetailMatch[1]));
      const {data:courses,error}=await query;if(error)throw error;
      if(courseDetailMatch&&!courses?.length)return fail("Published course not found",404,origin);
      const ids=(courses??[]).map((item:any)=>item.id);
      const {data:lessons,error:lessonError}=ids.length?await db.from("AcademyLesson").select("id,courseId,title,summary,content,resourceUrl,sequence").in("courseId",ids).order("sequence"):{data:[],error:null};
      if(lessonError)throw lessonError;
      const result=(courses??[]).map((course:any)=>({...course,lessons:(lessons??[]).filter((lesson:any)=>lesson.courseId===course.id).map((lesson:any)=>{const copy={...lesson};delete copy.courseId;return copy;})}));
      return courseDetailMatch?response({course:result[0]},200,origin):response({courses:result.map((course:any)=>({...course,lessons:course.lessons.map((lesson:any)=>{const copy={...lesson};delete copy.content;return copy;})}))},200,origin);
    }
    if(req.method==="GET"&&path==="/api/staff/academy/courses"){
      const {data:courses,error}=await db.from("AcademyCourse").select("*").order("updatedAt",{ascending:false});if(error)throw error;
      const ids=(courses??[]).map((item:any)=>item.id);
      const [{data:lessons,error:le},{data:enrollments,error:ee}]=await Promise.all([
        ids.length?db.from("AcademyLesson").select("courseId").in("courseId",ids):Promise.resolve({data:[],error:null}),
        ids.length?db.from("AcademyEnrollment").select("courseId").in("courseId",ids):Promise.resolve({data:[],error:null})
      ]);
      if(le)throw le;if(ee)throw ee;
      return response({courses:(courses??[]).map((course:any)=>({...course,_count:{lessons:(lessons??[]).filter((x:any)=>x.courseId===course.id).length,enrollments:(enrollments??[]).filter((x:any)=>x.courseId===course.id).length}}))},200,origin);
    }
    if(req.method==="POST"&&path==="/api/staff/academy/courses"){
      if(!adminOnly)return fail("Administrator access required",403,origin);
      const body=await readJson(req);
      if(!body||typeof body.slug!=="string"||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug)||typeof body.title!=="string"||body.title.trim().length<3||typeof body.description!=="string"||body.description.trim().length<20||![2,6].includes(body.durationMonths)||!Array.isArray(body.lessons)||body.lessons.length<1||body.lessons.length>100)return fail("Enter valid course details and at least one lesson",400,origin);
      const seen=new Set<number>();
      for(const lesson of body.lessons){if(!lesson||typeof lesson.title!=="string"||lesson.title.trim().length<3||typeof lesson.content!=="string"||lesson.content.trim().length<20||!Number.isInteger(lesson.sequence)||lesson.sequence<1||seen.has(lesson.sequence))return fail("Each lesson needs a unique sequence, title and learning content",400,origin);seen.add(lesson.sequence);}
      const courseId=crypto.randomUUID(),now=new Date().toISOString();
      const courseRow={id:courseId,slug:body.slug,title:body.title.trim(),description:body.description.trim(),durationMonths:body.durationMonths,credentialLabel:typeof body.credentialLabel==="string"?body.credentialLabel.slice(0,120):"Certificate of completion",accreditationNote:typeof body.accreditationNote==="string"?body.accreditationNote.slice(0,500):"Non-accredited course unless separately verified and approved.",status:"DRAFT",createdAt:now,updatedAt:now};
      const {data:course,error:courseError}=await db.from("AcademyCourse").insert(courseRow).select("*").single();
      if(courseError)throw courseError;
      const lessonRows=body.lessons.map((lesson:any)=>({id:crypto.randomUUID(),courseId,title:lesson.title.trim(),summary:typeof lesson.summary==="string"?lesson.summary.slice(0,500):"",content:lesson.content.trim(),resourceUrl:typeof lesson.resourceUrl==="string"?lesson.resourceUrl:null,sequence:lesson.sequence,createdAt:now,updatedAt:now}));
      const {data:lessons,error:lessonsError}=await db.from("AcademyLesson").insert(lessonRows).select("*");
      if(lessonsError){await db.from("AcademyCourse").delete().eq("id",courseId);throw lessonsError;}
      return response({course:{...course,lessons:lessons??[]}},201,origin);
    }
    const courseStatusMatch=path.match(/^\/api\/staff\/academy\/courses\/([^/]+)\/status$/);
    if(req.method==="PATCH"&&courseStatusMatch){
      if(!adminOnly)return fail("Administrator access required",403,origin);
      const body=await readJson(req);if(!body||!["PUBLISHED","ARCHIVED","DRAFT"].includes(body.status))return fail("Invalid course status",400,origin);
      const id=decodeURIComponent(courseStatusMatch[1]);
      const {count,error:countError}=await db.from("AcademyLesson").select("id",{count:"exact",head:true}).eq("courseId",id);
      if(countError)throw countError;if(body.status==="PUBLISHED"&&(count??0)<1)return fail("Add at least one lesson before publishing",400,origin);
      const {data:course,error}=await db.from("AcademyCourse").update({status:body.status,publishedAt:body.status==="PUBLISHED"?new Date().toISOString():null,updatedAt:new Date().toISOString()}).eq("id",id).select("*").maybeSingle();
      if(error)throw error;if(!course)return fail("Course not found",404,origin);return response({course},200,origin);
    }
    if(req.method==="GET"&&path==="/api/me/academy/enrollments"){
      const {data:enrollments,error}=await db.from("AcademyEnrollment").select("*").eq("customerId",customer!.id).order("enrolledAt",{ascending:false});
      if(error)throw error;
      const courseIds=[...new Set((enrollments??[]).map((item:any)=>item.courseId))],enrollmentIds=(enrollments??[]).map((item:any)=>item.id);
      const [{data:courses,error:ce},{data:lessons,error:le},{data:progress,error:pe}]=await Promise.all([
        courseIds.length?db.from("AcademyCourse").select("*").in("id",courseIds):Promise.resolve({data:[],error:null}),
        courseIds.length?db.from("AcademyLesson").select("*").in("courseId",courseIds).order("sequence"):Promise.resolve({data:[],error:null}),
        enrollmentIds.length?db.from("AcademyLessonProgress").select("*").in("enrollmentId",enrollmentIds):Promise.resolve({data:[],error:null})
      ]);
      if(ce)throw ce;if(le)throw le;if(pe)throw pe;const courseMap=new Map((courses??[]).map((x:any)=>[x.id,x]));
      return response({enrollments:(enrollments??[]).map((enrollment:any)=>{
        const course:any=courseMap.get(enrollment.courseId);const courseLessons=(lessons??[]).filter((lesson:any)=>lesson.courseId===enrollment.courseId),done=(progress??[]).filter((item:any)=>item.enrollmentId===enrollment.id);
        return {...enrollment,course:{...course,lessons:courseLessons},progress:done,completedLessons:done.length,totalLessons:courseLessons.length,progressPercent:courseLessons.length?Math.round(done.length/courseLessons.length*100):0};
      })},200,origin);
    }
    if(req.method==="POST"&&path==="/api/me/academy/enrollments"){
      const body=await readJson(req);if(!body||typeof body.courseId!=="string")return fail("A course ID is required",400,origin);
      const {data:course,error:courseError}=await db.from("AcademyCourse").select("id").eq("id",body.courseId).eq("status","PUBLISHED").maybeSingle();
      if(courseError)throw courseError;if(!course)return fail("Published course not found",404,origin);
      const {data:existing,error:existingError}=await db.from("AcademyEnrollment").select("*").eq("customerId",customer!.id).eq("courseId",course.id).maybeSingle();
      if(existingError)throw existingError;
      const {data:enrollment,error}=existing
        ?await db.from("AcademyEnrollment").update({status:"ACTIVE",completedAt:null,updatedAt:new Date().toISOString()}).eq("id",existing.id).select("*").single()
        :await db.from("AcademyEnrollment").insert({id:crypto.randomUUID(),customerId:customer!.id,courseId:course.id,status:"ACTIVE"}).select("*").single();
      if(error)throw error;return response({enrollment},200,origin);
    }
    const lessonCompleteMatch=path.match(/^\/api\/me\/academy\/enrollments\/([^/]+)\/lessons\/([^/]+)\/complete$/);
    if(req.method==="POST"&&lessonCompleteMatch){
      const enrollmentId=decodeURIComponent(lessonCompleteMatch[1]),lessonId=decodeURIComponent(lessonCompleteMatch[2]);
      const {data:enrollment,error:enrollmentError}=await db.from("AcademyEnrollment").select("*").eq("id",enrollmentId).eq("customerId",customer!.id).neq("status","WITHDRAWN").maybeSingle();
      if(enrollmentError)throw enrollmentError;if(!enrollment)return fail("Course enrolment not found",404,origin);
      const {data:lesson,error:lessonError}=await db.from("AcademyLesson").select("id").eq("id",lessonId).eq("courseId",enrollment.courseId).maybeSingle();
      if(lessonError)throw lessonError;if(!lesson)return fail("Lesson does not belong to this course",404,origin);
      const {error:progressError}=await db.from("AcademyLessonProgress").upsert({id:crypto.randomUUID(),enrollmentId,lessonId,completedAt:new Date().toISOString()},{onConflict:"enrollmentId,lessonId",ignoreDuplicates:false});
      if(progressError)throw progressError;
      const [{count:completed,error:completedError},{count:total,error:totalError}]=await Promise.all([
        db.from("AcademyLessonProgress").select("id",{count:"exact",head:true}).eq("enrollmentId",enrollmentId),
        db.from("AcademyLesson").select("id",{count:"exact",head:true}).eq("courseId",enrollment.courseId)
      ]);
      if(completedError)throw completedError;if(totalError)throw totalError;
      const complete=(total??0)>0&&(completed??0)>=(total??0),now=new Date().toISOString();
      const {data:updated,error:updateError}=await db.from("AcademyEnrollment").update({status:complete?"COMPLETED":"ACTIVE",completedAt:complete?now:null,updatedAt:now}).eq("id",enrollmentId).select("*").single();
      if(updateError)throw updateError;
      return response({enrollment:updated,completedLessons:completed??0,totalLessons:total??0,progressPercent:total?Math.round((completed??0)/total*100):0},200,origin);
    }

    // Farm inventory is controlled by active administrators and written as an
    // append-only ledger. A market quote is an observation, never an executable
    // price or proof that a customer has bought or sold livestock.
    const plotSpatialMatch = path.match(/^\/api\/staff\/estates\/([^/]+)\/plots\/([^/]+)\/spatial-location$/);
    if (req.method === "PATCH" && plotSpatialMatch) {
      if (customer?.role !== "ADMIN" || customer?.accountStatus !== "ACTIVE") {
        return fail("Only an active Boatswain administrator may verify plot spatial positions",403,origin);
      }
      const estateId=decodeURIComponent(plotSpatialMatch[1]);
      const plotId=decodeURIComponent(plotSpatialMatch[2]);
      const body=await readJson(req);
      const worldX=body?.worldX==null?null:Number(body.worldX);
      const worldZ=body?.worldZ==null?null:Number(body.worldZ);
      const worldRotation=body?.worldRotation==null?0:Number(body.worldRotation);
      const spatialReference=typeof body?.spatialReference==="string"?body.spatialReference.trim():"";
      const spatialVerified=body?.spatialVerified===true;
      const hasAnyCoordinate=worldX!==null||worldZ!==null;
      if ((worldX!==null&&!Number.isFinite(worldX))||(worldZ!==null&&!Number.isFinite(worldZ))||
          (worldRotation!==null&&(!Number.isFinite(worldRotation)||Math.abs(worldRotation)>360))||
          (hasAnyCoordinate&&(worldX===null||worldZ===null||spatialReference.length<3||spatialReference.length>160))||
          (worldX!==null&&(worldX < -500 || worldX > 500))||
          (worldZ!==null&&(worldZ < -303.514 || worldZ > 303.514))||
          (spatialVerified&&(!hasAnyCoordinate||!spatialReference))) {
        return fail("Provide both plot coordinates inside the approved 1,000 m × 607.028 m project envelope and a spatial reference before verification",400,origin);
      }
      const {data:plot,error}=await db.from("Plot").update({
        worldX,worldZ,worldRotation,spatialReference:spatialReference||null,
        spatialVerified,spatialVerifiedAt:spatialVerified?new Date().toISOString():null,
        spatialVerifiedBy:spatialVerified?customer!.id:null
      }).eq("id",plotId).eq("estateId",estateId)
        .select('id,"plotCode","sizeSqm","priceKobo",status,"worldX","worldZ","worldRotation","spatialReference","spatialVerified","spatialVerifiedAt"')
        .maybeSingle();
      if(error)throw error;
      if(!plot)return fail("Plot was not found in the selected estate",404,origin);
      return response({plot,message:spatialVerified?"Plot position verified by an active administrator.":"Plot spatial position saved as unverified draft geometry."},200,origin);
    }

    if (path.startsWith("/api/staff/farm/") &&
        (customer?.role !== "ADMIN" || customer?.accountStatus !== "ACTIVE")) {
      return fail("Only an active Boatswain administrator may manage farm inventory, inspect sale requests and approve market prices",403,origin);
    }
    if (req.method === "GET" && path === "/api/farm/market") {
      const [{data:assets,error:assetError},{data:balances,error:balanceError},{data:quotes,error:quoteError}] = await Promise.all([
        db.from("FarmAsset").select('id,code,displayName,category,unit,active').eq("active",true).order("displayName"),
        db.from("FarmInventoryBalance").select('assetId,onHandQuantity,weightedAcquisitionCostKobo,lastMovementAt'),
        db.from("FarmMarketQuote").select('id,assetId,unitPriceKobo,currency,sourceName,sourceReference,observedAt,recordedAt,indicative').order("observedAt",{ascending:false}).limit(500)
      ]);
      if(assetError)throw assetError;if(balanceError)throw balanceError;if(quoteError)throw quoteError;
      const balanceByAsset=new Map((balances??[]).map((item:any)=>[item.assetId,item]));
      const latestQuoteByAsset=new Map<string,any>();
      for(const quote of quotes??[])if(!latestQuoteByAsset.has(quote.assetId))latestQuoteByAsset.set(quote.assetId,quote);
      return response({assets:(assets??[]).map((asset:any)=>({
        ...asset,balance:balanceByAsset.get(asset.id)??{onHandQuantity:"0",weightedAcquisitionCostKobo:null},
        latestQuote:latestQuoteByAsset.get(asset.id)??null
      })),priceStatus:"INDICATIVE_OBSERVATIONS_ONLY",message:"Quotes are manually recorded indicative observations. They are not live exchange prices or guaranteed buy-back offers."},200,origin);
    }
    if(req.method==="GET"&&path==="/api/staff/farm/care-plans"){
      const {data,error}=await db.from("FarmCarePlan").select('id,assetId,title,startDate,months,plannedQuantity,monthlyCostKobo,currency,notes,createdBy,createdAt,costs:FarmCareCost(id,periodStart,description,quantity,unitCostKobo,actualCostKobo,serviceReference,recordedAt,actualRecordedAt,actualRecordedBy)').order("createdAt",{ascending:false}).limit(200);
      if(error)throw error;
      return response({plans:data??[],message:"Care plan values are estimates. Actual service delivery and costs must be recorded separately."},200,origin);
    }
    if(req.method==="POST"&&path==="/api/staff/farm/care-plans"){
      const body=await readJson(req),months=Number(body?.months),quantity=Number(body?.plannedQuantity);
      if(!body||typeof body.assetId!=="string"||!validId(body.assetId)||typeof body.title!=="string"||body.title.trim().length<3||body.title.length>160||
        typeof body.startDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(body.startDate)||![2,4,6,12].includes(months)||
        !Number.isFinite(quantity)||quantity<=0||quantity>1000000000||!Array.isArray(body.costItems)||body.costItems.length<1||body.costItems.length>50)
        return fail("Provide a valid farm asset, title, start date, 2/4/6/12-month period, planned quantity and 1–50 cost lines",400,origin);
      const costItems=[];
      for(const item of body.costItems){
        const lineQuantity=Number(item?.quantity),unitCost=Number(item?.unitCostKobo);
        if(!item||typeof item.description!=="string"||item.description.trim().length<2||item.description.length>160||
          !Number.isFinite(lineQuantity)||lineQuantity<=0||lineQuantity>1000000000||!Number.isSafeInteger(unitCost)||unitCost<0)
          return fail("Each care cost needs a description, positive quantity and non-negative unit cost in kobo",400,origin);
        costItems.push({description:item.description.trim(),quantity:lineQuantity,unitCostKobo:unitCost});
      }
      const {data,error}=await db.rpc("create_farm_care_plan",{
        p_asset_id:body.assetId,p_title:body.title.trim(),p_start_date:body.startDate,p_months:months,
        p_planned_quantity:quantity,p_notes:typeof body.notes==="string"?body.notes.slice(0,2000):"",
        p_created_by:customer!.id,p_cost_items:costItems
      });
      if(error)return fail(error.message??"Unable to create farm care plan",400,origin);
      return response({plan:data,message:"Itemized care schedule saved. Each month has planned costs; record actual service and costs separately."},201,origin);
    }
    const farmCareCostMatch=path.match(/^\\/api\\/staff\\/farm\\/care-costs\\/([^/]+)\\/record$/);
    if(req.method==="POST"&&farmCareCostMatch){
      const costId=decodeURIComponent(farmCareCostMatch[1]),body=await readJson(req);
      const actualCostKobo=Number(body?.actualCostKobo);
      const serviceReference=typeof body?.serviceReference==="string"?body.serviceReference.trim():"";
      if(!validId(costId)||!Number.isSafeInteger(actualCostKobo)||actualCostKobo<0||serviceReference.length<4||serviceReference.length>160){
        return fail("Provide a planned care-cost line, a non-negative actual cost in kobo and a service/delivery reference",400,origin);
      }
      const {data,error}=await db.rpc("record_farm_care_cost",{
        p_cost_id:costId,p_actual_cost_kobo:actualCostKobo,p_service_reference:serviceReference,p_staff_id:customer!.id
      });
      if(error)return fail(error.message??"Unable to record actual care cost",409,origin);
      return response({cost:data,message:"Actual care cost recorded with staff identity and timestamp. This planned cost line cannot be overwritten; corrections require a separate adjustment record."},201,origin);
    }
    if (req.method === "GET" && path === "/api/staff/farm/orders") {
      const status=url.searchParams.get("status");
      const allowed=["DRAFT","PLACED","PARTIALLY_RECEIVED","RECEIVED","CANCELLED"];
      if(status&&!allowed.includes(status))return fail("Invalid farm order status filter",400,origin);
      let query=db.from("FarmOrder").select('id,orderNumber,customerId,status,supplierName,supplierReference,notes,createdBy,createdAt,updatedAt,receivedAt,lines:FarmOrderLine(id,assetId,description,orderedQuantity,receivedQuantity,unitCostKobo,currency,createdAt)').order("createdAt",{ascending:false}).limit(200);
      if(status)query=query.eq("status",status);
      const {data,error}=await query;
      if(error)throw error;
      return response({orders:data??[]},200,origin);
    }
    if (req.method === "POST" && path === "/api/staff/farm/orders") {
      const body=await readJson(req);
      if(!body||typeof body.orderNumber!=="string"||body.orderNumber.trim().length<4||body.orderNumber.length>64||
        typeof body.supplierName!=="string"||body.supplierName.trim().length<2||body.supplierName.length>160||
        !Array.isArray(body.lines)||body.lines.length<1||body.lines.length>100||
        (body.customerId!==undefined&&body.customerId!==null&&typeof body.customerId!=="string"))
        return fail("Provide an order number, supplier and between 1 and 100 valid order lines",400,origin);
      const lines=[];
      for(const line of body.lines){
        const quantity=Number(line?.orderedQuantity),cost=Number(line?.unitCostKobo);
        if(!line||typeof line.assetId!=="string"||!validId(line.assetId)||!Number.isFinite(quantity)||quantity<=0||quantity>1000000000||
          !Number.isSafeInteger(cost)||cost<0||typeof (line.description??"")!=="string"||(line.description??"").length>500)
          return fail("Each order line needs a valid asset, positive quantity, description and non-negative unit cost in kobo",400,origin);
        lines.push({assetId:line.assetId,orderedQuantity:quantity,unitCostKobo:cost,description:line.description??""});
      }
      const {data,error}=await db.rpc("create_farm_order",{
        p_order_number:body.orderNumber.trim(),p_customer_id:body.customerId??null,
        p_supplier_name:body.supplierName.trim(),p_supplier_reference:typeof body.supplierReference==="string"?body.supplierReference.slice(0,160):null,
        p_notes:typeof body.notes==="string"?body.notes.slice(0,2000):"",
        p_created_by:customer!.id,p_lines:lines
      });
      if(error){if(error.code==="23505")return fail("That farm order number already exists",409,origin);return fail(error.message??"Unable to create farm order",400,origin);}
      return response({order:data,message:"Farm purchase order created. Stock is added only when quantities are received and recorded."},201,origin);
    }
    const receiveFarmLineMatch=path.match(/^\/api\/staff\/farm\/order-lines\/([^/]+)\/receive$/);
    if(req.method==="POST"&&receiveFarmLineMatch){
      const lineId=decodeURIComponent(receiveFarmLineMatch[1]),body=await readJson(req);
      const quantity=Number(body?.quantity),reference=typeof body?.reference==="string"?body.reference.trim():"";
      if(!validId(lineId)||!Number.isFinite(quantity)||quantity<=0||quantity>1000000000||reference.length<4||reference.length>160)
        return fail("Provide a valid order line, positive received quantity and unique reference",400,origin);
      const {data,error}=await db.rpc("receive_farm_order_line",{
        p_order_line_id:lineId,p_quantity:quantity,p_reference:reference,p_recorded_by:customer!.id
      });
      if(error){if(error.code==="23505")return fail("That receiving reference has already been used",409,origin);return fail(error.message??"Unable to receive farm stock",409,origin);}
      return response({receipt:data,message:"Received stock and inventory movement were recorded atomically."},201,origin);
    }
    if(req.method==="GET"&&path==="/api/staff/farm/sale-requests"){
      const status=url.searchParams.get("status")||"PENDING_INSPECTION";
      if(!["PENDING_INSPECTION","ACCEPTED","REJECTED","EXPIRED"].includes(status))return fail("Invalid sale request status",400,origin);
      const {data,error}=await db.from("FarmCustomerSaleRequest")
        .select('id,customerId,assetId,quantity,status,quoteId,createdAt,reviewedAt,reviewReason,customer:Customer(fullName,email),asset:FarmAsset(displayName,unit),quote:FarmMarketQuote(unitPriceKobo,sourceName,sourceReference,observedAt,indicative)')
        .eq("status",status).order("createdAt",{ascending:true}).limit(200);
      if(error)throw error;
      return response({requests:data??[]},200,origin);
    }
    const saleReviewMatch=path.match(/^\/api\/staff\/farm\/sale-requests\/([^/]+)\/review$/);
    if(req.method==="POST"&&saleReviewMatch){
      const requestId=decodeURIComponent(saleReviewMatch[1]),body=await readJson(req);
      const decision=typeof body?.decision==="string"?body.decision.toUpperCase():"";
      const reason=typeof body?.reason==="string"?body.reason.trim():"";
      if(!validId(requestId)||!["ACCEPT","REJECT"].includes(decision)||reason.length<5||reason.length>1000)
        return fail("Provide a valid sale request, ACCEPT or REJECT decision and review reason",400,origin);
      const {data,error}=await db.rpc("review_customer_farm_sale_request",{
        p_request_id:requestId,p_staff_id:customer!.id,p_decision:decision,p_reason:reason
      });
      if(error)return fail("Sale request review failed. Confirm it is still pending and that the customer still owns the livestock.",409,origin);
      const reviewStatus=data?.status;
      const message=reviewStatus==="ACCEPTED"
        ?"Livestock accepted after inspection. Operational stock and customer NGN wallet ledger were updated."
        :reviewStatus==="EXPIRED"
          ?"The sale request or approved price expired. No stock or wallet entry was created; the customer must submit a new request."
          :"Sale request rejected. No wallet credit or inventory movement was posted.";
      return response({review:data,message},200,origin);
    }
    if (req.method === "GET" && path === "/api/staff/farm/assets") {
      const [{data:assets,error:assetError},{data:balances,error:balanceError},{data:quotes,error:quoteError}] = await Promise.all([
        db.from("FarmAsset").select('*').order("displayName"),
        db.from("FarmInventoryBalance").select('*'),
        db.from("FarmMarketQuote").select('*').order("observedAt",{ascending:false}).limit(500)
      ]);
      if(assetError)throw assetError;if(balanceError)throw balanceError;if(quoteError)throw quoteError;
      const balanceByAsset=new Map((balances??[]).map((item:any)=>[item.assetId,item]));
      const latestQuoteByAsset=new Map<string,any>();
      for(const quote of quotes??[])if(!latestQuoteByAsset.has(quote.assetId))latestQuoteByAsset.set(quote.assetId,quote);
      return response({assets:(assets??[]).map((asset:any)=>({...asset,balance:balanceByAsset.get(asset.id)??null,latestQuote:latestQuoteByAsset.get(asset.id)??null}))},200,origin);
    }
    const farmMovementMatch=path.match(/^\/api\/staff\/farm\/assets\/([^/]+)\/movements$/);
    if(req.method==="POST"&&farmMovementMatch){
      const assetId=decodeURIComponent(farmMovementMatch[1]),body=await readJson(req);
      const movementType=String(body?.movementType??"").toUpperCase();
      if(movementType==="SALE")return fail("Customer livestock sales must go through physical inspection and the wallet-ledger settlement workflow; manual stock movements cannot post customer sales",403,origin);
      const movementTypes=["OPENING","PURCHASE","LOSS","ADJUSTMENT","TRANSFER_IN","TRANSFER_OUT"];
      const quantity=Number(body?.quantityDelta);
      const unitCostKobo=Number(body?.unitCostKobo);
      const reference=typeof body?.reference==="string"?body.reference.trim():"";
      if(!validId(assetId)||!movementTypes.includes(movementType)||!Number.isFinite(quantity)||quantity===0||Math.abs(quantity)>1000000000||
        !Number.isSafeInteger(unitCostKobo)||unitCostKobo<0||reference.length<4||reference.length>160){
        return fail("Provide a valid movement type, non-zero quantity, non-negative unit cost in kobo and unique reference",400,origin);
      }
      const positive=["OPENING","PURCHASE","TRANSFER_IN"].includes(movementType);
      const negative=["LOSS","TRANSFER_OUT"].includes(movementType);
      if((positive&&quantity<=0)||(negative&&quantity>=0)){
        return fail("Use a positive quantity for stock received and a negative quantity for stock leaving",400,origin);
      }
      const {data,error}=await db.from("FarmInventoryMovement").insert({
        id:crypto.randomUUID(),assetId,orderLineId:null,movementType,quantityDelta:quantity,
        unitCostKobo,reference,notes:typeof body.notes==="string"?body.notes.slice(0,1000):"",
        recordedBy:customer!.id
      }).select('id,assetId,movementType,quantityDelta,unitCostKobo,reference,notes,createdAt').single();
      if(error){if(error.code==="23505")return fail("That movement reference has already been used",409,origin);if(error.code==="P0001")return fail(error.message,409,origin);throw error;}
      return response({movement:data,message:"Inventory movement recorded in the append-only farm ledger."},201,origin);
    }
    const farmQuoteMatch=path.match(/^\/api\/staff\/farm\/assets\/([^/]+)\/quotes$/);
    if(req.method==="POST"&&farmQuoteMatch){
      const assetId=decodeURIComponent(farmQuoteMatch[1]),body=await readJson(req);
      const unitPriceKobo=Number(body?.unitPriceKobo);
      const sourceName=typeof body?.sourceName==="string"?body.sourceName.trim():"";
      const observedAt=typeof body?.observedAt==="string"?new Date(body.observedAt):new Date();
      const sourceReference=typeof body?.sourceReference==="string"?body.sourceReference.trim():"";
      const executable=body?.executable===true;
      if(!validId(assetId)||!Number.isSafeInteger(unitPriceKobo)||unitPriceKobo<=0||sourceName.length<2||sourceName.length>120||
        !Number.isFinite(observedAt.getTime())||observedAt.getTime()>Date.now()+5*60_000||
        sourceReference.length>160||(executable&&(sourceReference.length<4||observedAt.getTime()<Date.now()-24*60*60*1000))){
        return fail("Provide a positive price, named source and valid recent observation. Executable prices also require a supporting source reference.",400,origin);
      }
      const {data,error}=await db.from("FarmMarketQuote").insert({
        id:crypto.randomUUID(),assetId,unitPriceKobo,currency:"NGN",sourceName,
        sourceReference:sourceReference||null,observedAt:observedAt.toISOString(),indicative:!executable,recordedBy:customer!.id
      }).select('id,assetId,unitPriceKobo,currency,sourceName,sourceReference,observedAt,recordedAt,indicative').single();
      if(error)throw error;
      return response({quote:data,message:executable?"Approved executable price recorded. Trades remain subject to stock, ownership and wallet checks.":"Indicative market observation recorded. It cannot execute a trade or create wallet credit."},201,origin);
    }
    if(req.method==="GET"&&path==="/api/staff/finance/summary"){
      const {data,error}=await db.rpc("get_finance_funding_summary");
      if(error)throw error;
      return response({summary:data??{}},200,origin);
    }
    if(req.method==="GET"&&path==="/api/staff/finance/fundings"){
      const status=url.searchParams.get("status");
      const allowedStatuses=["RECEIVED","SETTLED","REJECTED","REVERSED"];
      if(status&&!allowedStatuses.includes(status))return fail("Invalid funding status filter",400,origin);
      const requestedLimit=Number(url.searchParams.get("limit")??25);
      const requestedOffset=Number(url.searchParams.get("offset")??0);
      if(!Number.isSafeInteger(requestedLimit)||requestedLimit<1||!Number.isSafeInteger(requestedOffset)||requestedOffset<0||requestedOffset>10000000)
        return fail("Funding pagination must use a positive integer limit and a valid offset",400,origin);
      const limit=Math.min(100,requestedLimit);
      const offset=requestedOffset;
      const query=db.from("WalletFunding")
        .select('id,provider,providerTransactionId,amountKobo,currency,status,settledAt,createdAt,customer:Customer(id,fullName,email,phone),virtualAccount:VirtualAccount(id,accountName,bankName,accountNumber,status)',{count:"exact"})
        .order("createdAt",{ascending:false}).range(offset,offset+limit-1);
      if(status)query.eq("status",status);
      const {data,error,count}=await query;
      if(error)throw error;
      return response({fundings:data??[],total:count??0,limit,offset},200,origin);
    }
    const financeReviewMatch=path.match(/^\/api\/staff\/finance\/fundings\/([^/]+)\/reviews$/);
    if(req.method==="GET"&&financeReviewMatch){
      const fundingId=decodeURIComponent(financeReviewMatch[1]);
      const {data,error}=await db.from("FinanceFundingReview")
        .select('id,disposition,reason,externalReference,createdAt,reviewer:Customer(fullName,email)')
        .eq("walletFundingId",fundingId).order("createdAt",{ascending:false}).limit(100);
      if(error)throw error;
      return response({reviews:data??[]},200,origin);
    }
    if(req.method==="POST"&&financeReviewMatch){
      const fundingId=decodeURIComponent(financeReviewMatch[1]),body=await readJson(req);
      if(!validId(fundingId))return fail("Invalid funding record identifier",400,origin);
      if(!body||!["MATCHED","INVESTIGATING","ESCALATED"].includes(body.disposition)||typeof body.reason!=="string"||body.reason.trim().length<5||body.reason.length>1000)
        return fail("Choose MATCHED, INVESTIGATING or ESCALATED and provide a review reason of 5–1000 characters",400,origin);
      const externalReference=body.externalReference===undefined||body.externalReference===null?"":String(body.externalReference).trim();
      if(externalReference.length>160)return fail("External reference must be 160 characters or fewer",400,origin);
      const {data:funding,error:fundingError}=await db.from("WalletFunding").select("id").eq("id",fundingId).maybeSingle();
      if(fundingError)throw fundingError;
      if(!funding)return fail("Funding record not found",404,origin);
      const {data,error}=await db.from("FinanceFundingReview").insert({
        id:crypto.randomUUID(),walletFundingId:fundingId,reviewedByCustomerId:customer!.id,
        disposition:body.disposition,reason:body.reason.trim(),externalReference:externalReference||null
      }).select("id,disposition,reason,externalReference,createdAt").single();
      if(error)throw error;
      return response({review:data,ledgerChanged:false,message:"Finance review recorded. Wallet balances change only after trusted provider verification and settlement."},201,origin);
    }
    if (req.method === "GET" && path === "/api/staff/customers") {
      const {data,error}=await db.from("Customer").select('id,"fullName",email,phone,role,"accountStatus","createdAt"')
        .order("createdAt",{ascending:false}).limit(300);
      if(error)throw error;
      return response({customers:data??[]},200,origin);
    }
    const accountReviewsMatch=path.match(/^\/api\/staff\/customers\/([^/]+)\/reviews$/);
    if(req.method==="GET"&&accountReviewsMatch){
      const customerId=decodeURIComponent(accountReviewsMatch[1]);
      const [accountReviews,roleReviews]=await Promise.all([
        db.from("CustomerAccountReview").select('id,"previousStatus","newStatus",reason,"reviewedByCustomerId","createdAt"').eq("customerId",customerId).limit(100),
        db.from("CustomerRoleReview").select('id,"previousRole","newRole",reason,"reviewedByCustomerId","createdAt"').eq("customerId",customerId).limit(100)
      ]);
      if(accountReviews.error)throw accountReviews.error;if(roleReviews.error)throw roleReviews.error;
      const reviews=[
        ...(accountReviews.data??[]).map((item:any)=>({...item,type:"ACCOUNT_STATUS"})),
        ...(roleReviews.data??[]).map((item:any)=>({...item,type:"ROLE"}))
      ].sort((a:any,b:any)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime()).slice(0,100);
      return response({reviews},200,origin);
    }
    const roleMatch=path.match(/^\/api\/staff\/customers\/([^/]+)\/role$/);
    if(req.method==="PATCH"&&roleMatch){
      const customerId=decodeURIComponent(roleMatch[1]),body=await readJson(req);
      if(!body||!["CUSTOMER","SALES","FINANCE"].includes(body.role)||typeof body.reason!=="string"||body.reason.trim().length<5||body.reason.length>1000)
        return fail("Choose CUSTOMER, SALES or FINANCE and enter a reason of at least five characters",400,origin);
      const {data,error}=await db.rpc("update_customer_role",{p_customer_id:customerId,p_admin_id:customer!.id,p_role:body.role,p_reason:body.reason.trim()});
      if(error){const message=error.message??"";return fail(message.includes("not found")?"Customer account not found":message.includes("active administrator")?"Your administrator account is not active":"Unable to record this role change",403,origin);}
      return response({roleChange:data},200,origin);
    }
    const accountStatusMatch=path.match(/^\/api\/staff\/customers\/([^/]+)\/status$/);
    if(req.method==="PATCH"&&accountStatusMatch){
      const customerId=decodeURIComponent(accountStatusMatch[1]),body=await readJson(req);
      if(!body||!["PENDING","ACTIVE","SUSPENDED","REJECTED"].includes(body.status)||typeof body.reason!=="string"||body.reason.trim().length<5||body.reason.length>1000)
        return fail("Choose a valid account status and enter a review reason of at least five characters",400,origin);
      const {data,error}=await db.rpc("update_customer_account_status",{p_customer_id:customerId,p_admin_id:customer!.id,p_status:body.status,p_reason:body.reason.trim()});
      if(error){const message=error.message??"";return fail(message.includes("not found")?"Customer account not found":message.includes("active administrator")?"Your administrator account is not active":"Unable to record this account review",403,origin);}
      return response({review:data},200,origin);
    }
    if (req.method === "GET" && path === "/api/staff/estates") {
      const {data,error}=await db.from("Estate").select('id,name,slug,location,description,published,plots:Plot(id,plotCode,sizeSqm,priceKobo,status)').order("name");
      if(error) throw error;
      return response({estates:data??[]},200,origin);
    }
    if (req.method === "POST" && path === "/api/staff/estates") {
      const body=await readJson(req);
      if(!body||typeof body.name!=="string"||body.name.trim().length<2||typeof body.slug!=="string"||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug)||typeof body.location!=="string"||body.location.trim().length<2)
        return fail("Enter a valid estate name, URL slug and location",400,origin);
      const {data,error}=await db.from("Estate").insert({id:crypto.randomUUID(),name:body.name.trim(),slug:body.slug,location:body.location.trim(),description:typeof body.description==="string"?body.description.slice(0,5000):"",published:body.published===true})
        .select("id,name,slug,location,description,published").single();
      if(error) throw error;
      return response({estate:data},201,origin);
    }
    const addPlotMatch=path.match(/^\/api\/staff\/estates\/([^/]+)\/plots$/);
    if(req.method==="POST"&&addPlotMatch){
      const estateId=decodeURIComponent(addPlotMatch[1]),body=await readJson(req);
      if(!body||typeof body.plotCode!=="string"||!body.plotCode.trim()) return fail("A plot code is required",400,origin);
      const sizeSqm=body.sizeSqm===undefined?null:Number(body.sizeSqm);
      if(sizeSqm!==null&&(!Number.isInteger(sizeSqm)||sizeSqm<=0||sizeSqm>1000000)) return fail("Invalid plot size",400,origin);
      const priceKobo=body.priceKobo===undefined?null:String(body.priceKobo);
      if(priceKobo!==null&&!/^\d{1,18}$/.test(priceKobo)) return fail("Invalid plot price",400,origin);
      const {data,error}=await db.from("Plot").insert({id:crypto.randomUUID(),estateId,plotCode:body.plotCode.trim(),sizeSqm,priceKobo})
        .select('id,plotCode,sizeSqm,priceKobo,status').single();
      if(error) throw error;
      return response({plot:data},201,origin);
    }
    const patchPlotMatch=path.match(/^\/api\/staff\/plots\/([^/]+)$/);
    if(req.method==="PATCH"&&patchPlotMatch){
      const body=await readJson(req),updates:Record<string,unknown>={updatedAt:new Date().toISOString()};
      if(body&&Object.hasOwn(body,"sizeSqm")){const size=body.sizeSqm===null?null:Number(body.sizeSqm);if(size!==null&&(!Number.isInteger(size)||size<=0||size>1000000))return fail("Invalid plot size",400,origin);updates.sizeSqm=size;}
      if(body&&Object.hasOwn(body,"priceKobo")){const price=body.priceKobo===null?null:String(body.priceKobo);if(price!==null&&!/^\d{1,18}$/.test(price))return fail("Invalid plot price",400,origin);updates.priceKobo=price;}
      if(body&&Object.hasOwn(body,"status")){if(!["AVAILABLE","RESERVED","ALLOCATED","WITHDRAWN"].includes(body.status))return fail("Invalid plot status",400,origin);updates.status=body.status;}
      if(Object.keys(updates).length===1)return fail("At least one plot field is required",400,origin);
      const {data,error}=await db.from("Plot").update(updates).eq("id",decodeURIComponent(patchPlotMatch[1])).select('id,plotCode,sizeSqm,priceKobo,status').maybeSingle();
      if(error)throw error;if(!data)return fail("Plot not found",404,origin);
      return response({plot:data},200,origin);
    }
    if(req.method==="POST"&&path.startsWith("/api/plots/")&&path.endsWith("/reservations")&&customer?.accountStatus!=="ACTIVE"){
      return fail("Your account must be approved by Boatswain before you can reserve a plot.",403,origin);
    }
    if(req.method==="POST"&&path.startsWith("/api/plots/")&&path.endsWith("/reservations")){
      const plotId=decodeURIComponent(path.split("/")[3]);
      const {data,error}=await db.rpc("create_plot_reservation",{p_customer_id:customer!.id,p_plot_id:plotId});
      if(error){const message=error.message??"";return fail(message.includes("not currently available")?"This plot is no longer available":"Unable to reserve this plot",409,origin);}
      return response({reservation:data},201,origin);
    }
    if(req.method==="GET"&&path==="/api/staff/enquiries"){
      const {data,error}=await db.from("Enquiry").select("id,fullName,email,phone,interest,message,contactConsent,createdAt").order("createdAt",{ascending:false}).limit(200);
      if(error)throw error;return response({enquiries:data??[]},200,origin);
    }
    const estimateMatch=path.match(/^\/api\/me\/design-projects\/([^/]+)\/estimates$/);
    if(req.method==="POST"&&estimateMatch){
      const projectId=decodeURIComponent(estimateMatch[1]);
      if(!await ownedProject(projectId,customer!.id))return fail("Design project not found",404,origin);
      const body=await readJson(req);
      const area=Number(body?.floorAreaSqm),rate=Number(body?.rateNairaPerSqm),contingency=Number(body?.contingencyPercent??10);
      if(!Number.isFinite(area)||area<=0||area>100000||!Number.isFinite(rate)||rate<0||rate>1000000000||!Number.isFinite(contingency)||contingency<0||contingency>100)
        return fail("Enter valid floor area, rate and contingency assumptions",400,origin);
      const baseKobo=BigInt(Math.round(area*rate*100));
      const contingencyBps=Math.round(contingency*100);
      const totalKobo=baseKobo+(baseKobo*BigInt(contingencyBps)+9999n)/10000n;
      const {data:estimate,error}=await db.from("ConstructionEstimate").insert({
        id:crypto.randomUUID(),projectId,currency:"NGN",floorAreaSqm:Math.round(area*100)/100,
        ratePerSqmKobo:String(Math.round(rate*100)),baseAmountKobo:String(baseKobo),
        contingencyBasisPts:contingencyBps,totalEstimateKobo:String(totalKobo),
        assumptions:body.assumptions&&typeof body.assumptions==="object"?body.assumptions:{}
      }).select("id,currency,floorAreaSqm,ratePerSqmKobo,baseAmountKobo,contingencyBasisPts,totalEstimateKobo,assumptions,createdAt").single();
      if(error)throw error;
      return response({estimate},201,origin);
    }
    return fail("Route not found",404,origin);
  } catch (error) {
    console.error("Boatswain API request failed", error);
    return fail("The Boatswain service could not complete this request",500,origin);
  }
});