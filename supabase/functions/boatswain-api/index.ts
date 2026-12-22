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
  "https://vpjqwkmnwdlbbibkzdip.supabase.co",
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
  const { data, error } = await db.from("DesignProject").select("*")
    .eq("id", projectId).eq("customerId", customerId).maybeSingle();
  if (error) throw error;
  return data;
}
function validId(value: string) { return /^[A-Za-z0-9_-]{1,80}$/.test(value); }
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
      const { count, error: adminCheckError } = await db.from("Customer")
        .select("id", { count: "exact", head: true }).eq("role", "ADMIN");
      if (adminCheckError) throw adminCheckError;
      if ((count ?? 0) > 0) return fail("An administrator already exists. Owner bootstrap is locked for manual review.", 409, origin);
      const { data: existing, error: lookupError } = await db.from("OwnerBootstrap")
        .select("status").eq("email", ownerEmail).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing && !["FAILED"].includes(existing.status))
        return fail("The owner invitation has already been issued or processed.", 409, origin);
      if (existing) {
        const { error } = await db.from("OwnerBootstrap").update({
          status: "INVITING", invitedAt: new Date().toISOString(), failureReason: null, updatedAt: new Date().toISOString()
        }).eq("email", ownerEmail).eq("status", "FAILED");
        if (error) throw error;
      } else {
        const { error } = await db.from("OwnerBootstrap").insert({
          email: ownerEmail, status: "INVITING", invitedAt: new Date().toISOString()
        });
        if (error) throw error;
      }
      const { data: invitation, error: inviteError } = await db.auth.admin.inviteUserByEmail(ownerEmail, {
        data: { full_name: "Boatswain Owner" },
        redirectTo: "https://boatswaingroup.github.io/"
      });
      if (inviteError) {
        await db.from("OwnerBootstrap").update({
          status: "FAILED", failureReason: inviteError.message.slice(0, 500), updatedAt: new Date().toISOString()
        }).eq("email", ownerEmail);
        return fail("Supabase could not send the owner invitation. Check Auth email delivery and redirect settings before retrying.", 503, origin);
      }
      await db.from("OwnerBootstrap").update({
        status: "INVITED", authUserId: invitation.user.id, updatedAt: new Date().toISOString()
      }).eq("email", ownerEmail).eq("status", "INVITING");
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
        .select('id,"plotCode","sizeSqm","priceKobo",status')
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
        .select('id,title,description,status,createdAt,updatedAt,versions:DesignVersion(id,versionNumber,createdAt),assets:DesignAsset(id)')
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
      const projectId=crypto.randomUUID();
      const { data, error } = await db.from("DesignProject").insert({
        id: projectId, customerId: customer!.id, title: body.title.trim(),
        description: typeof body.description === "string" ? body.description.slice(0, 3000) : ""
      }).select("id,title,description,status,createdAt,updatedAt").single();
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
      const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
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
    const staffRoute = path.startsWith("/api/staff/");
    const activeStaff=customer?.accountStatus==="ACTIVE"&&["ADMIN","SALES","FINANCE"].includes(customer?.role);
    const financeStaffRoute=path.startsWith("/api/staff/finance/");
    const staffEnquiryRoute=path==="/api/staff/enquiries"&&req.method==="GET";
    if (staffRoute && (!activeStaff || (customer?.role!=="ADMIN" && !(customer?.role==="FINANCE"&&(financeStaffRoute||staffEnquiryRoute)) && !(customer?.role==="SALES"&&staffEnquiryRoute)))) {
      return fail("An active authorized staff account with the required department permission is required",403,origin);
    }
    // Farm inventory is controlled by active administrators and written as an
    // append-only ledger. A market quote is an observation, never an executable
    // price or proof that a customer has bought or sold livestock.
    if (path.startsWith("/api/staff/farm/") && customer?.role !== "ADMIN") {
      return fail("Only an active Boatswain administrator may manage farm inventory and market observations",403,origin);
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
      const movementTypes=["OPENING","PURCHASE","SALE","LOSS","ADJUSTMENT","TRANSFER_IN","TRANSFER_OUT"];
      const movementType=String(body?.movementType??"").toUpperCase();
      const quantity=Number(body?.quantityDelta);
      const unitCostKobo=Number(body?.unitCostKobo);
      const reference=typeof body?.reference==="string"?body.reference.trim():"";
      if(!validId(assetId)||!movementTypes.includes(movementType)||!Number.isFinite(quantity)||quantity===0||Math.abs(quantity)>1000000000||
        !Number.isSafeInteger(unitCostKobo)||unitCostKobo<0||reference.length<4||reference.length>160){
        return fail("Provide a valid movement type, non-zero quantity, non-negative unit cost in kobo and unique reference",400,origin);
      }
      const positive=["OPENING","PURCHASE","TRANSFER_IN"].includes(movementType);
      const negative=["SALE","LOSS","TRANSFER_OUT"].includes(movementType);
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
      if(!validId(assetId)||!Number.isSafeInteger(unitPriceKobo)||unitPriceKobo<0||sourceName.length<2||sourceName.length>120||
        !Number.isFinite(observedAt.getTime())||observedAt.getTime()>Date.now()+5*60_000||sourceReference.length>160){
        return fail("Provide a valid price in kobo, source name and observation date",400,origin);
      }
      const {data,error}=await db.from("FarmMarketQuote").insert({
        id:crypto.randomUUID(),assetId,unitPriceKobo,currency:"NGN",sourceName,
        sourceReference:sourceReference||null,observedAt:observedAt.toISOString(),indicative:true,recordedBy:customer!.id
      }).select('id,assetId,unitPriceKobo,currency,sourceName,sourceReference,observedAt,recordedAt,indicative').single();
      if(error)throw error;
      return response({quote:data,message:"Indicative market observation recorded. It does not create a trade or wallet credit."},201,origin);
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