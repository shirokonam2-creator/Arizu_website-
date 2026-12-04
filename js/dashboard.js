async function loadDashboard() {
  const welcome = document.getElementById('welcome');
  const guildBox = document.getElementById('guilds');
  try {
    const meResponse = await fetch('/api/me');
    if (meResponse.status === 401) {
      window.location.href = '/login.html';
      return;
    }
    if (!meResponse.ok) throw new Error('Không thể tải tài khoản.');
    const meData = await meResponse.json();
    welcome.textContent = `Xin chào, ${meData.user.globalName} (@${meData.user.username})`;

    const guildResponse = await fetch('/api/guilds');
    if (guildResponse.status === 401) {
      guildBox.textContent = 'Phiên Discord đã hết hạn. Vui lòng đăng nhập lại.';
      return;
    }
    if (!guildResponse.ok) throw new Error('Không thể tải danh sách server.');
    const data = await guildResponse.json();
    guildBox.replaceChildren();

    if (!data.guilds.length) {
      guildBox.textContent = 'Không tìm thấy server nào mà tài khoản có quyền quản lý.';
      return;
    }

    for (const guild of data.guilds) {
      const card = document.createElement('article');
      card.className = 'guild';
      if (guild.icon) {
        const img = document.createElement('img');
        img.alt = '';
        img.src = `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=64`;
        card.appendChild(img);
      }
      const name = document.createElement('strong');
      name.textContent = guild.name;
      card.appendChild(name);
      const role = document.createElement('p');
      role.className = 'muted';
      role.textContent = guild.owner ? 'Chủ sở hữu' : 'Có quyền quản lý server';
      card.appendChild(role);
      guildBox.appendChild(card);
    }
  } catch (error) {
    welcome.textContent = error.message;
    guildBox.textContent = 'Hãy kiểm tra backend và cấu hình Discord OAuth2.';
  }
}

document.getElementById('logout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  window.location.href = '/index.html';
});

loadDashboard();
