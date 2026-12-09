const supabaseClient = window.supabase.createClient(
  CONFIG.SUPABASE_URL,
  CONFIG.SUPABASE_ANON_KEY
);

let currentUser = null;
let currentRole = "user";
let allReports = [];

const STATUS_LABELS = {
  hijau: "HIJAU • Lancar",
  kuning: "KUNING • Insiden",
  merah: "MERAH • Macet"
};

const COLOR_TO_CLASS = {
  hijau: "sparse_traffic",
  kuning: "accident",
  merah: "dense_traffic"
};

const authArea = document.getElementById("authArea");
const reportSection = document.getElementById("reportSection");
const openFormBtn = document.getElementById("openFormBtn");
const toggleFormBtn = document.getElementById("toggleFormBtn");
const reportForm = document.getElementById("reportForm");
const locationInput = document.getElementById("locationInput");
const photoInput = document.getElementById("photoInput");
const photoPreview = document.getElementById("photoPreview");
const previewPlaceholder = document.querySelector(".preview-placeholder");
const submitReportBtn = document.getElementById("submitReportBtn");
const reportStatus = document.getElementById("reportStatus");
const searchInput = document.getElementById("searchInput");
const statusFilter = document.getElementById("statusFilter");
const verifiedFilter = document.getElementById("verifiedFilter");
const refreshBtn = document.getElementById("refreshBtn");
const reportsContainer = document.getElementById("reportsContainer");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeImageUrl(url) {
  return /^https?:\/\//i.test(url || "") ? url : "";
}

async function loginWithGoogle() {
  const redirectUrl = window.location.origin + window.location.pathname;
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: redirectUrl }
  });
  if (error) alert("Gagal login Google: " + error.message);
}

async function logout() {
  await supabaseClient.auth.signOut();
}

async function loadUserProfile(user) {
  currentUser = user;
  currentRole = "user";

  if (!user) {
    renderAuthUI();
    openFormBtn.classList.add("hidden");
    reportSection.classList.add("hidden");
    renderReports();
    return;
  }

  const { data } = await supabaseClient
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .single();

  if (data && data.role) {
    currentRole = data.role;
  }

  renderAuthUI(data?.full_name || user.email);
  openFormBtn.classList.remove("hidden");
  renderReports();
}

function renderAuthUI(displayName = "") {
  if (!currentUser) {
    authArea.innerHTML = `<button id="loginBtn" class="btn btn-primary">Masuk dengan Google</button>`;
    document.getElementById("loginBtn").addEventListener("click", loginWithGoogle);
    return;
  }

  const adminBadge = currentRole === "admin" ? `<span class="admin-tag">Admin</span>` : "";
  authArea.innerHTML = `
    <span class="user-pill">${escapeHtml(displayName)}</span>
    ${adminBadge}
    <button id="logoutBtn" class="btn btn-secondary">Keluar</button>
  `;
  document.getElementById("logoutBtn").addEventListener("click", logout);
}

async function fetchReports() {
  reportsContainer.innerHTML = `<p class="empty-state">Memuat laporan lalu lintas...</p>`;
  const { data, error } = await supabaseClient
    .from("traffic_reports")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    reportsContainer.innerHTML = `<p class="empty-state">Gagal memuat data: ${escapeHtml(error.message)}</p>`;
    return;
  }

  allReports = data || [];
  updateStats();
  renderReports();
}

function updateStats() {
  document.getElementById("statTotal").textContent = allReports.length;
  document.getElementById("statHijau").textContent = allReports.filter(r => r.status_color === "hijau").length;
  document.getElementById("statKuning").textContent = allReports.filter(r => r.status_color === "kuning").length;
  document.getElementById("statMerah").textContent = allReports.filter(r => r.status_color === "merah").length;
}

function renderReports() {
  const keyword = searchInput.value.trim().toLowerCase();
  const statusVal = statusFilter.value;
  const verifiedVal = verifiedFilter.value;

  const filtered = allReports.filter(item => {
    const matchSearch = item.location_name.toLowerCase().includes(keyword);
    const matchStatus = statusVal === "all" || item.status_color === statusVal;
    const matchVerified =
      verifiedVal === "all" ||
      (verifiedVal === "verified" && item.is_verified) ||
      (verifiedVal === "unverified" && !item.is_verified);
    return matchSearch && matchStatus && matchVerified;
  });

  if (filtered.length === 0) {
    reportsContainer.innerHTML = `<p class="empty-state">Belum ada laporan lalu lintas yang sesuai filter.</p>`;
    return;
  }

  reportsContainer.innerHTML = filtered.map(item => {
    const color = ["hijau", "kuning", "merah"].includes(item.status_color) ? item.status_color : "kuning";
    const confidencePct = Math.round((Number(item.confidence) || 0) * 100);
    const createdStr = new Date(item.created_at).toLocaleString("id-ID", {
      dateStyle: "medium",
      timeStyle: "short"
    });
    const imgUrl = safeImageUrl(item.image_url);
    const verifiedBadge = item.is_verified
      ? `<span class="badge badge-verified">✓ Terverifikasi Admin</span>`
      : `<span class="badge badge-pending">Menunggu Verifikasi</span>`;

    const isOwner = currentUser && currentUser.id === item.user_id;
    const isAdmin = currentRole === "admin";

    let controlsHtml = "";
    if (isAdmin || isOwner) {
      controlsHtml = `<div class="admin-box">`;
      if (isAdmin) {
        controlsHtml += `
          <div class="admin-row">
            <select class="correct-select" data-id="${escapeHtml(item.id)}">
              <option value="hijau" ${color === "hijau" ? "selected" : ""}>Hijau (Lancar)</option>
              <option value="kuning" ${color === "kuning" ? "selected" : ""}>Kuning (Insiden)</option>
              <option value="merah" ${color === "merah" ? "selected" : ""}>Merah (Macet)</option>
            </select>
            <button class="btn btn-primary btn-sm save-status-btn" data-id="${escapeHtml(item.id)}">
              Simpan &amp; Verifikasi
            </button>
          </div>
        `;
      }
      controlsHtml += `<div class="admin-row">`;
      if (isAdmin && !item.is_verified) {
        controlsHtml += `
          <button class="btn btn-success btn-sm verify-btn" data-id="${escapeHtml(item.id)}">
            Verifikasi Langsung
          </button>
        `;
      }
      if (isOwner) {
        controlsHtml += `
          <button class="btn btn-danger btn-sm delete-btn" data-id="${escapeHtml(item.id)}">
            Hapus Laporan
          </button>
        `;
      }
      controlsHtml += `</div></div>`;
    }

    return `
      <article class="report-card">
        <img class="report-img" src="${escapeHtml(imgUrl)}" alt="Foto ${escapeHtml(item.location_name)}" />
        <div class="report-body">
          <div class="badge-row">
            <span class="badge badge-${color}">${STATUS_LABELS[color]}</span>
            ${verifiedBadge}
          </div>
          <h3 class="report-title">${escapeHtml(item.location_name)}</h3>
          <p class="report-meta">
            Prediksi: <strong>${escapeHtml(item.predicted_class)}</strong> (${confidencePct}%) • ${escapeHtml(createdStr)}
          </p>
          <div class="advice-box">
            <strong>Saran Gemini AI:</strong><br />
            ${escapeHtml(item.ai_advice || "Tidak ada saran.")}
          </div>
          ${controlsHtml}
        </div>
      </article>
    `;
  }).join("");

  document.querySelectorAll(".verify-btn").forEach(btn => {
    btn.addEventListener("click", () => verifyReport(btn.dataset.id));
  });
  document.querySelectorAll(".save-status-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const select = document.querySelector(`.correct-select[data-id="${btn.dataset.id}"]`);
      updateReportStatus(btn.dataset.id, select.value);
    });
  });
  document.querySelectorAll(".delete-btn").forEach(btn => {
    btn.addEventListener("click", () => deleteReport(btn.dataset.id));
  });
}

async function verifyReport(reportId) {
  const { error } = await supabaseClient
    .from("traffic_reports")
    .update({ is_verified: true })
    .eq("id", reportId);
  if (error) return alert("Gagal verifikasi: " + error.message);
  fetchReports();
}

async function updateReportStatus(reportId, newColor) {
  const { error } = await supabaseClient
    .from("traffic_reports")
    .update({
      status_color: newColor,
      predicted_class: COLOR_TO_CLASS[newColor],
      is_verified: true
    })
    .eq("id", reportId);
  if (error) return alert("Gagal memperbarui status: " + error.message);
  fetchReports();
}

async function deleteReport(reportId) {
  if (!confirm("Yakin ingin menghapus laporan ini?")) return;
  const { error } = await supabaseClient.from("traffic_reports").delete().eq("id", reportId);
  if (error) return alert("Gagal menghapus laporan: " + error.message);
  fetchReports();
}

photoInput.addEventListener("change", () => {
  const file = photoInput.files[0];
  if (!file) {
    photoPreview.classList.add("hidden");
    previewPlaceholder.classList.remove("hidden");
    return;
  }
  photoPreview.src = URL.createObjectURL(file);
  photoPreview.classList.remove("hidden");
  previewPlaceholder.classList.add("hidden");
});

reportForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return alert("Silakan masuk dengan Google terlebih dahulu.");

  const locationName = locationInput.value.trim();
  const file = photoInput.files[0];
  if (!locationName || !file) return;

  submitReportBtn.disabled = true;
  reportStatus.textContent = "1/3 Mengirim foto ke model CNN & Gemini AI...";

  try {
    const formData = new FormData();
    formData.append("location_name", locationName);
    formData.append("file", file);

    const apiRes = await fetch(`${CONFIG.API_BASE_URL}/predict`, {
      method: "POST",
      body: formData
    });

    if (!apiRes.ok) throw new Error(`API backend error (${apiRes.status})`);
    const prediction = await apiRes.json();

    reportStatus.textContent = "2/3 Mengunggah foto bukti ke Supabase Storage...";
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `${currentUser.id}/${Date.now()}_${safeName}`;

    const { error: uploadError } = await supabaseClient.storage
      .from("road-photos")
      .upload(filePath, file);
    if (uploadError) throw uploadError;

    const { data: publicUrlData } = supabaseClient.storage
      .from("road-photos")
      .getPublicUrl(filePath);

    reportStatus.textContent = "3/3 Menyimpan laporan ke database...";
    const { error: insertError } = await supabaseClient
      .from("traffic_reports")
      .insert({
        user_id: currentUser.id,
        location_name: prediction.location_name,
        image_url: publicUrlData.publicUrl,
        predicted_class: prediction.predicted_class,
        status_color: prediction.status_color,
        confidence: prediction.confidence,
        ai_advice: prediction.ai_advice,
        is_verified: false
      });
    if (insertError) throw insertError;

    reportStatus.textContent = "Laporan berhasil dikirim!";
    reportForm.reset();
    photoPreview.classList.add("hidden");
    previewPlaceholder.classList.remove("hidden");
    await fetchReports();
  } catch (err) {
    reportStatus.textContent = "Terjadi kesalahan: " + err.message;
  } finally {
    submitReportBtn.disabled = false;
  }
});

openFormBtn.addEventListener("click", () => {
  reportSection.classList.remove("hidden");
  reportStatus.textContent = "";
});
toggleFormBtn.addEventListener("click", () => reportSection.classList.add("hidden"));
searchInput.addEventListener("input", renderReports);
statusFilter.addEventListener("change", renderReports);
verifiedFilter.addEventListener("change", renderReports);
refreshBtn.addEventListener("click", fetchReports);

supabaseClient.auth.onAuthStateChange((_event, session) => {
  loadUserProfile(session?.user || null);
});

(async () => {
  const { data: { session } } = await supabaseClient.auth.getSession();
  await loadUserProfile(session?.user || null);
  await fetchReports();
})();
