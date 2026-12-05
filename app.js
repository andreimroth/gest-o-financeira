// 1) Cole aqui a URL e a chave anon/public do seu projeto Supabase.
// A chave anon é própria para uso no navegador quando as políticas RLS estão corretas.
// NUNCA coloque a service_role key neste arquivo.
const SUPABASE_URL = "COLE_A_URL_DO_SEU_PROJETO";
const SUPABASE_ANON_KEY = "COLE_A_CHAVE_ANON_PUBLIC";

const configured = SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("COLE_") && !SUPABASE_ANON_KEY.includes("COLE_");

const db = configured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const $ = (id) => document.getElementById(id);
let currentUser = null;
let household = null;
let member = null;
let currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let authMode = "login";
let expenses = [];

function money(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function monthStart(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-01`;
}
function monthEnd(date) {
  return new Date(date.getFullYear(), date.getMonth()+1, 0).toISOString().slice(0,10);
}
function showScreen(name) {
  ["auth-screen","setup-screen","dashboard-screen"].forEach(id => $(id).classList.add("hidden"));
  $(name).classList.remove("hidden");
  $("logout-btn").classList.toggle("hidden", name === "auth-screen");
}
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}
function message(id, text, good=false) {
  $(id).textContent = text;
  $(id).style.color = good ? "#4b8057" : "";
}
function setAuthMode(mode) {
  authMode = mode;
  $("login-tab").classList.toggle("active", mode === "login");
  $("signup-tab").classList.toggle("active", mode === "signup");
  $("auth-title").textContent = mode === "login" ? "Bem-vindo de volta" : "Crie seu acesso";
  $("auth-description").textContent = mode === "login"
    ? "Entre para acessar o controle financeiro."
    : "Use seu e-mail pessoal. Sua esposa terá um login separado.";
  $("auth-submit").textContent = mode === "login" ? "Entrar" : "Criar minha conta";
  $("auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  message("auth-message", "");
}
async function handleAuth(event) {
  event.preventDefault();
  if (!db) return message("auth-message", "Configure a URL e a chave do Supabase no arquivo app.js antes de entrar.");
  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;
  $("auth-submit").disabled = true;
  message("auth-message", authMode === "login" ? "Entrando..." : "Criando sua conta...", true);
  try {
    const result = authMode === "login"
      ? await db.auth.signInWithPassword({ email, password })
      : await db.auth.signUp({ email, password });
    if (result.error) throw result.error;
    if (authMode === "signup" && !result.data.session) {
      message("auth-message", "Conta criada! Confirme seu e-mail e depois volte para entrar.", true);
      return;
    }
    currentUser = result.data.user;
    await loadUserWorkspace();
  } catch (error) {
    message("auth-message", error.message || "Não foi possível autenticar.");
  } finally {
    $("auth-submit").disabled = false;
  }
}
async function loadUserWorkspace() {
  const { data: memberships, error } = await db
    .from("household_members")
    .select("household_id,user_id,display_name,role")
    .eq("user_id", currentUser.id)
    .limit(1);
  if (error) throw error;
  if (!memberships || !memberships.length) {
    showScreen("setup-screen");
    $("user-label").textContent = currentUser.email;
    return;
  }
  member = memberships[0];
  const { data: home, error: homeError } = await db
    .from("households").select("id,name,invite_code").eq("id", member.household_id).single();
  if (homeError) throw homeError;
  household = home;
  $("user-label").textContent = member.display_name;
  $("invite-code-display").textContent = household.invite_code;
  showScreen("dashboard-screen");
  await loadExpenses();
}
async function createHousehold(event) {
  event.preventDefault();
  try {
    const { data, error } = await db.rpc("create_household", {
      p_name: $("household-name").value.trim(),
      p_display_name: $("creator-name").value.trim()
    });
    if (error) throw error;
    await loadUserWorkspace();
    toast("Espaço financeiro criado!");
  } catch (error) { message("setup-message", error.message); }
}
async function joinHousehold(event) {
  event.preventDefault();
  try {
    const { error } = await db.rpc("join_household", {
      p_invite_code: $("invite-code").value.trim(),
      p_display_name: $("join-name").value.trim()
    });
    if (error) throw error;
    await loadUserWorkspace();
    toast("Você entrou no espaço financeiro!");
  } catch (error) { message("setup-message", error.message); }
}
async function loadExpenses() {
  $("month-label").textContent = currentMonth.toLocaleDateString("pt-BR", {month:"long",year:"numeric"});
  const { data, error } = await db.from("expenses")
    .select("*")
    .eq("household_id", household.id)
    .gte("due_date", monthStart(currentMonth))
    .lte("due_date", monthEnd(currentMonth))
    .order("due_date", {ascending:true});
  if (error) { toast("Erro ao carregar despesas: " + error.message); return; }
  expenses = data || [];
  renderDashboard();
}
function isLate(expense) {
  return !expense.is_paid && expense.due_date < new Date().toISOString().slice(0,10);
}
function renderDashboard() {
  const total = expenses.reduce((sum,e)=>sum+Number(e.amount),0);
  const paid = expenses.filter(e=>e.is_paid);
  const late = expenses.filter(isLate);
  const pending = expenses.filter(e=>!e.is_paid);
  $("total-amount").textContent = money(total);
  $("paid-amount").textContent = money(paid.reduce((s,e)=>s+Number(e.amount),0));
  $("pending-amount").textContent = money(pending.reduce((s,e)=>s+Number(e.amount),0));
  $("late-amount").textContent = money(late.reduce((s,e)=>s+Number(e.amount),0));
  $("paid-count").textContent = `${paid.length} ${paid.length===1?"conta paga":"contas pagas"}`;
  $("pending-count").textContent = `${pending.length} ${pending.length===1?"conta pendente":"contas pendentes"}`;
  $("late-count").textContent = `${late.length} ${late.length===1?"conta atrasada":"contas atrasadas"}`;

  const query = $("expense-search").value.trim().toLowerCase();
  const filter = $("status-filter").value;
  const visible = expenses.filter(e => {
    const matchesText = e.description.toLowerCase().includes(query);
    const matchesFilter = filter==="all" || (filter==="paid" && e.is_paid) ||
      (filter==="pending" && !e.is_paid) || (filter==="late" && isLate(e));
    return matchesText && matchesFilter;
  });
  const list = $("expense-list");
  if (!visible.length) {
    list.innerHTML = `<div class="empty-state"><span>✦</span><strong>${expenses.length ? "Nada encontrado" : "Nenhuma despesa neste mês"}</strong><p>${expenses.length ? "Tente mudar o filtro ou a busca." : "Comece adicionando a primeira conta."}</p></div>`;
  } else {
    list.innerHTML = visible.map(e => {
      const status = e.is_paid ? "Pago" : isLate(e) ? "Atrasado" : "Pendente";
      const cls = e.is_paid ? "status-paid" : isLate(e) ? "status-late" : "status-pending";
      const date = new Date(`${e.due_date}T12:00:00`).toLocaleDateString("pt-BR");
      return `<div class="expense-row">
        <div><div class="expense-name">${escapeHtml(e.description)}</div>
        <div class="expense-meta">${escapeHtml(e.responsible)} · Vence ${date} · ${escapeHtml(e.category)}</div></div>
        <div class="expense-value">${money(e.amount)}</div>
        <button class="status-pill ${cls}" data-toggle-paid="${e.id}" type="button">${status}</button>
      </div>`;
    }).join("");
  }
  renderPeopleSummary();
}
function renderPeopleSummary() {
  const people = ["Andre","Andrielly","Compartilhado"];
  const labels = {Andre:"André",Andrielly:"Andrielly",Compartilhado:"Compartilhado"};
  const sums = people.map(person => ({
    name: labels[person],
    amount: expenses.filter(e=>e.responsible===person).reduce((s,e)=>s+Number(e.amount),0)
  }));
  const max = Math.max(1,...sums.map(x=>x.amount));
  $("people-summary").innerHTML = sums.map(p=>`<div class="person-line">
    <div class="person-line-head"><span>${p.name}</span><strong>${money(p.amount)}</strong></div>
    <div class="progress"><span style="width:${Math.round(p.amount/max*100)}%"></span></div>
  </div>`).join("");
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
async function togglePaid(id) {
  const item = expenses.find(e=>e.id===id);
  if (!item) return;
  const next = !item.is_paid;
  const { error } = await db.from("expenses").update({
    is_paid: next, paid_at: next ? new Date().toISOString() : null
  }).eq("id", id).eq("household_id", household.id);
  if (error) return toast("Não foi possível atualizar: " + error.message);
  await loadExpenses();
  toast(next ? "Despesa marcada como paga." : "Pagamento desfeito.");
}
function openExpenseDialog() {
  $("expense-form").reset();
  $("expense-date").value = new Date(currentMonth.getFullYear(),currentMonth.getMonth(),1).toISOString().slice(0,10);
  $("expense-dialog").showModal();
}
async function saveExpense(event) {
  event.preventDefault();
  const payload = {
    household_id: household.id,
    description: $("expense-description").value.trim(),
    amount: Number($("expense-amount").value),
    due_date: $("expense-date").value,
    responsible: $("expense-owner").value,
    payment_source: $("expense-source").value,
    category: $("expense-category").value,
    is_paid: $("expense-paid").checked,
    paid_at: $("expense-paid").checked ? new Date().toISOString() : null,
    created_by: currentUser.id
  };
  try {
    const { error } = await db.from("expenses").insert(payload);
    if (error) throw error;
    $("expense-dialog").close();
    await loadExpenses();
    toast("Despesa cadastrada!");
  } catch (error) { message("expense-message", error.message); }
}
async function logout() {
  if (db) await db.auth.signOut();
  currentUser = household = member = null;
  showScreen("auth-screen");
}
async function init() {
  $("login-tab").addEventListener("click",()=>setAuthMode("login"));
  $("signup-tab").addEventListener("click",()=>setAuthMode("signup"));
  $("auth-form").addEventListener("submit",handleAuth);
  $("create-household-form").addEventListener("submit",createHousehold);
  $("join-household-form").addEventListener("submit",joinHousehold);
  $("logout-btn").addEventListener("click",logout);
  $("add-expense-open").addEventListener("click",openExpenseDialog);
  $("close-dialog").addEventListener("click",()=>$("expense-dialog").close());
  $("cancel-expense").addEventListener("click",()=>$("expense-dialog").close());
  $("expense-form").addEventListener("submit",saveExpense);
  $("expense-search").addEventListener("input",renderDashboard);
  $("status-filter").addEventListener("change",renderDashboard);
  $("prev-month").addEventListener("click",async()=>{currentMonth.setMonth(currentMonth.getMonth()-1);await loadExpenses();});
  $("next-month").addEventListener("click",async()=>{currentMonth.setMonth(currentMonth.getMonth()+1);await loadExpenses();});
  $("expense-list").addEventListener("click",e=>{
    const button=e.target.closest("[data-toggle-paid]");
    if(button) togglePaid(button.dataset.togglePaid);
  });
  $("copy-invite").addEventListener("click",async()=>{
    await navigator.clipboard.writeText(household.invite_code);
    toast("Código copiado!");
  });

  if (!configured) {
    message("auth-message","Antes de usar: configure SUPABASE_URL e SUPABASE_ANON_KEY no início do app.js.");
    return;
  }
  const { data:{session} } = await db.auth.getSession();
  if (session) {
    currentUser=session.user;
    try { await loadUserWorkspace(); }
    catch(error) { toast(error.message); }
  }
  db.auth.onAuthStateChange(async (_event,session)=>{
    if (session && !currentUser) {
      currentUser=session.user;
      try { await loadUserWorkspace(); } catch(error) { toast(error.message); }
    }
  });
}
document.addEventListener("DOMContentLoaded",init);
