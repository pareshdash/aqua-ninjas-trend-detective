async function renderAdminPage() {
  const { session, role } = await initAuthContext();
  const guardEl = document.getElementById("admin-guard");
  const panelEl = document.getElementById("admin-panel");
  const guardMsg = document.getElementById("admin-guard-msg");
  const loginBtn = document.getElementById("admin-login-btn");
  const authBar = document.getElementById("admin-auth-bar");

  if (loginBtn) {
    loginBtn.addEventListener("click", startGoogleOidcLogin);
  }

  if (!session) {
    guardEl.hidden = false;
    panelEl.hidden = true;
    guardMsg.textContent = "Please sign in with an authorized Site Admin Google account to manage user roles.";
    return;
  }

  if (authBar) {
    authBar.innerHTML = `
      <div class="auth-user-pill">
        ${session.picture ? `<img src="${session.picture}" alt="${session.name}" class="auth-avatar" />` : ""}
        <span>${session.email}</span>
        <span class="role-badge role-${role}">${formatRoleLabel(role)}</span>
      </div>
      <a href="../" class="var-btn">&larr; Back to Home</a>
      <button type="button" id="admin-logout-btn" class="var-btn">Logout</button>
    `;
    document.getElementById("admin-logout-btn").addEventListener("click", logoutOidc);
  }

  if (role !== "site_admin") {
    guardEl.hidden = false;
    panelEl.hidden = true;
    guardMsg.textContent = `Signed in as ${session.email} (${formatRoleLabel(role)}). Site Admin role is required to access /admin.`;
    if (loginBtn) loginBtn.textContent = "Switch Google Account";
    return;
  }

  guardEl.hidden = true;
  panelEl.hidden = false;

  await renderRolesTable(session.email);

  const form = document.getElementById("role-assign-form");
  if (form && !form.dataset.bound) {
    form.dataset.bound = "1";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("role-email-input").value.trim().toLowerCase();
      const assignedRole = document.getElementById("role-select-input").value;
      if (!email) return;
      saveRoleOverride(email, assignedRole);
      document.getElementById("role-email-input").value = "";
      await renderRolesTable(session.email);
    });
  }

  const exportBtn = document.getElementById("export-roles-btn");
  if (exportBtn && !exportBtn.dataset.bound) {
    exportBtn.dataset.bound = "1";
    exportBtn.addEventListener("click", async () => {
      const { merged } = await loadRoleMap();
      const blob = new Blob([JSON.stringify({ roles: merged }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "roles.json";
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}

async function renderRolesTable(currentAdminEmail) {
  const { baseRoles, overrides, merged } = await loadRoleMap();
  const tbody = document.getElementById("roles-tbody");
  const entries = Object.entries(merged).sort((a, b) => a[0].localeCompare(b[0]));

  tbody.innerHTML = entries
    .map(([email, r]) => {
      const isSelf = email === currentAdminEmail;
      const hasOverride = Object.prototype.hasOwnProperty.call(overrides, email);
      const sourceLabel = hasOverride ? "Admin Assigned (Browser)" : baseRoles[email] ? "roles.json (Default)" : "Default";
      return `
        <tr>
          <td><strong>${email}</strong>${isSelf ? ' <span class="muted">(You)</span>' : ""}</td>
          <td>
            <select class="city-select role-row-select" data-email="${email}" ${isSelf ? "disabled" : ""} style="padding:0.25rem 0.5rem;font-size:0.82rem;">
              <option value="contributor" ${r === "contributor" ? "selected" : ""}>Contributor</option>
              <option value="user" ${r === "user" ? "selected" : ""}>User</option>
              <option value="site_admin" ${r === "site_admin" ? "selected" : ""}>Site Admin</option>
            </select>
          </td>
          <td class="muted">${sourceLabel}</td>
          <td>
            ${
              hasOverride && !isSelf
                ? `<button type="button" class="drive-delete-btn role-remove-btn" data-email="${email}" title="Remove assignment">&times;</button>`
                : `<span class="muted">—</span>`
            }
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".role-row-select").forEach((sel) => {
    sel.addEventListener("change", async () => {
      saveRoleOverride(sel.getAttribute("data-email"), sel.value);
      await renderRolesTable(currentAdminEmail);
    });
  });

  tbody.querySelectorAll(".role-remove-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      removeRoleOverride(btn.getAttribute("data-email"));
      await renderRolesTable(currentAdminEmail);
    });
  });
}

document.addEventListener("DOMContentLoaded", renderAdminPage);
