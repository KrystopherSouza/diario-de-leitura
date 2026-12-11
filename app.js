/**
 * Meu Diário de Leitura — Aplicação Principal (ES6+)
 * Arquitetura modularizada em camadas lógicas:
 *   1. DateUtils      -> Manipulação segura de datas no fuso horário local
 *   2. StorageService -> Persistência offline no localStorage + Backup JSON
 *   3. Analytics      -> Cálculos mensais (total, média, recorde, dias sem ler)
 *   4. ChartRenderer  -> Gráfico de barras mensal interativo em SVG puro
 *   5. UIController   -> Gerenciamento de eventos, abas, modais e renderização
 */

'use strict';

/* ==========================================================================
   1. DateUtils — Utilitários de Data (Fuso Local)
   ========================================================================== */
const DateUtils = {
  /** Retorna a data de hoje no formato YYYY-MM-DD usando o fuso local do aparelho */
  todayISO() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  },

  /** Retorna ano e mês atuais no formato { year, month } (month de 1 a 12) */
  currentYearMonth() {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  },

  /** Retorna a quantidade de dias de um mês específico (considera anos bissextos) */
  getDaysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  },

  /** Formata "2026-12" -> "Dezembro/2026" */
  formatMonthYear(year, month) {
    const date = new Date(year, month - 1, 1);
    const monthName = date.toLocaleDateString('pt-BR', { month: 'long' });
    const capitalized = monthName.charAt(0).toUpperCase() + monthName.slice(1);
    return `${capitalized}/${year}`;
  },

  /** Formata "2026-12-03" -> "03/12/2026" */
  formatDateBR(isoDate) {
    if (!isoDate || !isoDate.includes('-')) return isoDate;
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  },

  /** Formata cabeçalho amigável para a data de hoje */
  formatTodayHeader() {
    return new Date().toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'short'
    });
  }
};

/* ==========================================================================
   1B. AuthService — Cadastro, Login e Sessão Local por Usuário
   ========================================================================== */
const AuthService = (() => {
  const ACCOUNTS_KEY = 'reading_journal_accounts_v1';
  const SESSION_KEY = 'reading_journal_active_user_v1';
  const LEGACY_DATA_KEY = 'reading_journal_v1';

  function loadAccounts() {
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveAccounts(accounts) {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  }

  /** Gera hash SHA-256 da senha (com fallback seguro caso crypto.subtle não esteja disponível) */
  async function hashPassword(password) {
    if (window.crypto?.subtle) {
      const bytes = new TextEncoder().encode(password);
      const digest = await window.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    let hash = 0;
    for (let i = 0; i < password.length; i++) {
      hash = (hash << 5) - hash + password.charCodeAt(i);
      hash |= 0;
    }
    return `fb_${hash}`;
  }

  function getCurrentUser() {
    const activeId = localStorage.getItem(SESSION_KEY);
    if (!activeId) return null;
    return loadAccounts().find((acc) => acc.id === activeId) || null;
  }

  async function register({ name, email, password }) {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName || !cleanEmail || password.length < 6) {
      throw new Error('Preencha nome, e-mail válido e senha com ao menos 6 caracteres.');
    }

    const accounts = loadAccounts();
    if (accounts.some((acc) => acc.email === cleanEmail)) {
      throw new Error('Este e-mail já está cadastrado.');
    }

    const user = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      email: cleanEmail,
      passwordHash: await hashPassword(password),
      createdAt: new Date().toISOString()
    };

    // Se for a primeira conta e houver dados legados no aparelho, migra para esta conta
    if (accounts.length === 0) {
      const legacyRaw = localStorage.getItem(LEGACY_DATA_KEY);
      if (legacyRaw) {
        localStorage.setItem(`reading_journal_data_${user.id}`, legacyRaw);
      }
    }

    accounts.push(user);
    saveAccounts(accounts);
    localStorage.setItem(SESSION_KEY, user.id);
    return user;
  }

  async function login({ email, password }) {
    const cleanEmail = email.trim().toLowerCase();
    const accounts = loadAccounts();
    const user = accounts.find((acc) => acc.email === cleanEmail);
    if (!user) {
      throw new Error('E-mail ou senha incorretos.');
    }
    const inputHash = await hashPassword(password);
    if (user.passwordHash !== inputHash) {
      throw new Error('E-mail ou senha incorretos.');
    }
    localStorage.setItem(SESSION_KEY, user.id);
    return user;
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
  }

  return { getCurrentUser, register, login, logout };
})();

/* ==========================================================================
   2. StorageService — Persistência em localStorage e Backup JSON
   ========================================================================== */
const StorageService = (() => {
  function getStorageKey() {
    const user = AuthService.getCurrentUser();
    return user ? `reading_journal_data_${user.id}` : 'reading_journal_v1';
  }

  const BOOK_COLORS = ['indigo', 'emerald', 'amber', 'rose', 'teal', 'graphite'];

  const DEFAULT_DATA = {
    version: 1,
    settings: {
      monthlyGoal: 300,
      theme: 'acid' // 'acid' | 'light' | 'sepia'
    },
    books: [],
    sessions: []
  };

  /** Lê e desserializa os dados do localStorage com fallback seguro */
  function readSettings(settings, fallback = DEFAULT_DATA.settings) {
    const goal = Number(settings?.monthlyGoal);
    return {
      monthlyGoal: Number.isSafeInteger(goal) && goal > 0 ? goal : fallback.monthlyGoal,
      theme: ['acid', 'light', 'sepia'].includes(settings?.theme) ? settings.theme : fallback.theme
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(getStorageKey());
      if (!raw) return structuredClone(DEFAULT_DATA);
      const parsed = JSON.parse(raw);
      return {
        version: 1,
        settings: readSettings(parsed.settings),
        books: Array.isArray(parsed.books) ? parsed.books : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : []
      };
    } catch (err) {
      console.error('Erro ao ler localStorage:', err);
      return structuredClone(DEFAULT_DATA);
    }
  }

  /** Atualiza preferências do usuário (meta mensal, tema) */
  function updateSettings(partial) {
    const data = load();
    data.settings = { ...data.settings, ...partial };
    save(data);
    return data;
  }

  /** Salva o estado completo no localStorage */
  function save(data) {
    localStorage.setItem(getStorageKey(), JSON.stringify(data));
  }

  /** Gera um ID único simples baseado em timestamp + aleatório */
  function createId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  /** Calcula o total de páginas lidas para um livro específico */
  function getBookPagesRead(data, bookId) {
    return data.sessions
      .filter((s) => s.bookId === bookId)
      .reduce((sum, s) => sum + Number(s.pages || 0), 0);
  }

  /** Cria ou atualiza um livro */
  function upsertBook(bookInput) {
    const data = load();
    const chosenColor = BOOK_COLORS.includes(bookInput.color)
      ? bookInput.color
      : BOOK_COLORS[data.books.length % BOOK_COLORS.length];

    if (bookInput.id) {
      const index = data.books.findIndex((b) => b.id === bookInput.id);
      if (index !== -1) {
        data.books[index] = {
          ...data.books[index],
          title: bookInput.title.trim(),
          author: bookInput.author.trim(),
          totalPages: Number(bookInput.totalPages),
          status: bookInput.status,
          coverId: bookInput.coverId,
          coverPhoto: bookInput.coverPhoto,
          autoCompleted: bookInput.status === 'completed' && data.books[index].autoCompleted === true,
          color: chosenColor
        };
      }
    } else {
      data.books.unshift({
        id: createId('bk'),
        title: bookInput.title.trim(),
        author: bookInput.author.trim(),
        totalPages: Number(bookInput.totalPages),
        status: bookInput.status,
        coverId: bookInput.coverId,
        coverPhoto: bookInput.coverPhoto,
        color: chosenColor,
        createdAt: new Date().toISOString()
      });
    }
    save(data);
    return data;
  }

  /** Exclui um livro e suas sessões associadas */
  function deleteBook(bookId) {
    const data = load();
    data.books = data.books.filter((b) => b.id !== bookId);
    data.sessions = data.sessions.filter((s) => s.bookId !== bookId);
    save(data);
    return data;
  }

  function updateReadingStatus(data, bookId) {
    const book = data.books.find((item) => item.id === bookId);
    if (!book) return null;
    const total = getBookPagesRead(data, bookId);
    if (book.status !== 'completed' && total >= book.totalPages) {
      book.status = 'completed';
      book.autoCompleted = true;
      return book.title;
    }
    if ((book.autoCompleted && total < book.totalPages) || (book.status === 'want_to_read' && total > 0)) {
      book.status = 'reading';
      book.autoCompleted = false;
    }
    return null;
  }

  /** Cria ou atualiza uma sessão de leitura; retorna também se o livro foi concluído */
  function upsertSession(sessionInput) {
    const data = load();
    let previousBookId;

    if (sessionInput.id) {
      const index = data.sessions.findIndex((s) => s.id === sessionInput.id);
      if (index !== -1) {
        previousBookId = data.sessions[index].bookId;
        data.sessions[index] = {
          ...data.sessions[index],
          bookId: sessionInput.bookId,
          date: sessionInput.date,
          mode: sessionInput.mode === 'position' ? 'position' : 'count',
          note: (sessionInput.note ?? data.sessions[index].note ?? '').trim(),
          pages: Number(sessionInput.pages)
        };
      }
    } else {
      data.sessions.push({
        id: createId('ses'),
        bookId: sessionInput.bookId,
        date: sessionInput.date,
        mode: sessionInput.mode === 'position' ? 'position' : 'count',
        note: (sessionInput.note || '').trim(),
        pages: Number(sessionInput.pages),
        createdAt: new Date().toISOString()
      });
    }

    if (previousBookId && previousBookId !== sessionInput.bookId) updateReadingStatus(data, previousBookId);
    const autoCompletedBookTitle = updateReadingStatus(data, sessionInput.bookId);

    save(data);
    return { data, autoCompletedBookTitle };
  }

  /** Exclui uma sessão de leitura */
  function deleteSession(sessionId) {
    const data = load();
    const removed = data.sessions.find((session) => session.id === sessionId);
    data.sessions = data.sessions.filter((s) => s.id !== sessionId);
    if (removed) updateReadingStatus(data, removed.bookId);
    save(data);
    return data;
  }

  /** Exporta o conteúdo atual como string JSON formatada */
  function exportJSON() {
    return JSON.stringify(load(), null, 2);
  }

  /** Valida e importa um arquivo JSON de backup */
  function importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || !Array.isArray(parsed.books) || !Array.isArray(parsed.sessions)) {
      throw new Error('Formato de backup inválido.');
    }
    const cleanData = {
      version: 1,
      settings: readSettings(parsed.settings, load().settings),
      books: parsed.books,
      sessions: parsed.sessions
    };
    save(cleanData);
    return cleanData;
  }

  return {
    load,
    updateSettings,
    getBookPagesRead,
    upsertBook,
    deleteBook,
    upsertSession,
    deleteSession,
    exportJSON,
    importJSON
  };
})();

/* ==========================================================================
   3. Analytics — Cálculos do Dashboard Mensal
   ========================================================================== */
const Analytics = {
  readingRewards(sessions, monthKey) {
    let total = 0;
    let before = 0;
    let during = 0;
    for (const session of sessions) {
      const pages = Number(session.pages);
      if (!Number.isSafeInteger(pages) || pages <= 0 || typeof session.date !== 'string') continue;
      total += pages;
      const month = session.date.slice(0, 7);
      if (month < monthKey) before += pages;
      if (month === monthKey) during += pages;
    }
    const xpFor = (pages) => Math.floor(pages / 5) * 10;
    const totalXP = xpFor(total);
    return {
      totalXP,
      level: 1 + Math.floor(totalXP / 100),
      levelProgress: totalXP % 100,
      nextRewardPages: 5 - total % 5,
      monthlyXP: xpFor(before + during) - xpFor(before)
    };
  },
  /**
   * Agrupa todas as leituras de um mês/ano (1 até o último dia)
   * e calcula métricas para os cards e destaques do gráfico.
   */
  computeMonthlyStats(sessions, year, month) {
    const daysInMonth = DateUtils.getDaysInMonth(year, month);
    const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;

    // Inicializa array de dias [1..daysInMonth] com 0 páginas
    const dailyTotals = Array.from({ length: daysInMonth }, (_, idx) => ({
      day: idx + 1,
      isoDate: `${monthPrefix}${String(idx + 1).padStart(2, '0')}`,
      pages: 0
    }));

    // Soma páginas por dia
    for (const session of sessions) {
      if (session.date && session.date.startsWith(monthPrefix)) {
        const dayNum = Number(session.date.slice(8, 10));
        if (dayNum >= 1 && dayNum <= daysInMonth) {
          dailyTotals[dayNum - 1].pages += Number(session.pages || 0);
        }
      }
    }

    const totalPages = dailyTotals.reduce((acc, d) => acc + d.pages, 0);
    const activeDays = dailyTotals.filter((d) => d.pages > 0);
    const zeroDaysCount = daysInMonth - activeDays.length;

    // Recorde do mês (maior quantidade > 0) e menor leitura (> 0)
    const maxPages = activeDays.length > 0 ? Math.max(...activeDays.map((d) => d.pages)) : 0;
    const minReadPages = activeDays.length > 0 ? Math.min(...activeDays.map((d) => d.pages)) : 0;

    const recordDays = activeDays.filter((d) => d.pages === maxPages).map((d) => d.day);

    // Para a média diária: se for o mês atual, divide pelos dias já decorridos; senão, pelos dias do mês
    const now = DateUtils.currentYearMonth();
    const isCurrentMonth = now.year === year && now.month === month;
    const divisorDays = isCurrentMonth ? new Date().getDate() : daysInMonth;
    const dailyAverage = divisorDays > 0 ? totalPages / divisorDays : 0;

    return {
      year,
      month,
      daysInMonth,
      divisorDays,
      dailyTotals,
      totalPages,
      dailyAverage,
      activeDaysCount: activeDays.length,
      zeroDaysCount,
      maxPages,
      minReadPages,
      recordDays
    };
  },

  /**
   * Calcula a sequência atual de dias seguidos com leitura (> 0 páginas),
   * considerando hoje ou ontem como ponto de partida ativo.
   */
  computeStreak(sessions) {
    const activeDates = new Set(
      sessions.filter((s) => Number(s.pages) > 0 && s.date).map((s) => s.date)
    );
    if (activeDates.size === 0) return 0;

    const cursor = new Date();
    const toLocalISO = (d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    // Se ainda não leu hoje, verifica se leu ontem para manter a sequência viva
    if (!activeDates.has(toLocalISO(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
      if (!activeDates.has(toLocalISO(cursor))) {
        return 0;
      }
    }

    let streak = 0;
    while (activeDates.has(toLocalISO(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  },

  /**
   * Retorna os 7 dias da semana atual (Seg a Dom) indicando quais tiveram leitura.
   */
  computeCurrentWeek(sessions) {
    const activeDates = new Set(
      sessions.filter((s) => Number(s.pages) > 0 && s.date).map((s) => s.date)
    );
    const today = new Date();
    const todayISO = DateUtils.todayISO();
    const dayOfWeek = today.getDay(); // 0=Dom, 1=Seg..6=Sab
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

    const monday = new Date(today);
    monday.setDate(today.getDate() + diffToMonday);

    const labels = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
    return labels.map((label, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        label,
        iso,
        hasReading: activeDates.has(iso),
        isToday: iso === todayISO
      };
    });
  },

  /** Calcula a média global por dia ativo para estimar previsão de término dos livros */
  computePacePerActiveDay(sessions) {
    const byDate = new Map();
    for (const s of sessions) {
      if (!s.date || Number(s.pages) <= 0) continue;
      byDate.set(s.date, (byDate.get(s.date) || 0) + Number(s.pages));
    }
    if (byDate.size === 0) return 0;
    const total = Array.from(byDate.values()).reduce((a, b) => a + b, 0);
    return total / byDate.size;
  }
};

/* ==========================================================================
   4. ChartRenderer — Gráfico de Barras Mensal Interativo em SVG Puro
   ========================================================================== */
const ChartRenderer = {
  /**
   * Renderiza o gráfico SVG completo dentro do container informado
   * e configura a interação de toque/clique em cada barra.
   */
  render(containerEl, tooltipEl, stats, selectedDay, onSelectDay) {
    const { dailyTotals, maxPages, minReadPages } = stats;
    const count = dailyTotals.length;

    // Dimensões lógicas do viewBox SVG
    const svgWidth = Math.max(520, count * 18 + 24);
    const svgHeight = 195;
    const padTop = 20;
    const padBottom = 26;
    const padLeft = 10;
    const padRight = 10;
    const plotWidth = svgWidth - padLeft - padRight;
    const plotHeight = svgHeight - padTop - padBottom;

    const scaleMax = maxPages > 0 ? maxPages : 20;
    const stepX = plotWidth / count;
    const barWidth = Math.max(8, Math.min(13, stepX * 0.62));

    // Linhas de grade horizontais (50% e 100%)
    const midY = padTop + plotHeight * 0.5;
    let svgContent = `
      <line class="chart-grid-line" x1="${padLeft}" y1="${padTop}" x2="${svgWidth - padRight}" y2="${padTop}" />
      <line class="chart-grid-line" x1="${padLeft}" y1="${midY}" x2="${svgWidth - padRight}" y2="${midY}" />
    `;

    // Constrói cada barra do dia 1 até 28/29/30/31
    const todayISO = DateUtils.todayISO();
    for (let i = 0; i < count; i++) {
      const item = dailyTotals[i];
      const xCenter = padLeft + i * stepX + stepX / 2;
      const barX = xCenter - barWidth / 2;

      let barHeight = 4; // Altura mínima clicável para dias com 0 páginas
      let barClass = 'chart-bar--zero';

      if (item.pages > 0) {
        barHeight = Math.max(8, (item.pages / scaleMax) * plotHeight);
        if (item.pages === maxPages) {
          barClass = 'chart-bar--record';
        } else if (item.pages === minReadPages && minReadPages < maxPages) {
          barClass = 'chart-bar--min';
        } else {
          barClass = 'chart-bar--normal';
        }
      }

      const barY = padTop + plotHeight - barHeight;
      const isSelected = selectedDay === item.day;
      const selectedClass = isSelected ? 'chart-bar--selected' : '';
      const isRecord = item.pages > 0 && item.pages === maxPages;
      const isToday = item.isoDate === todayISO;

      const labelClasses = [
        'chart-day-label',
        isRecord ? 'chart-day-label--record' : '',
        isToday ? 'chart-day-label--today' : ''
      ]
        .filter(Boolean)
        .join(' ');

      svgContent += `
        <g class="chart-bar-group" data-day="${item.day}" tabindex="0" role="button"
           aria-label="Dia ${item.day}: ${item.pages} páginas lidas${isToday ? ' (Hoje)' : ''}">
          <!-- Área invisível maior para facilitar o toque no iPhone -->
          <rect x="${xCenter - stepX / 2}" y="${padTop}" width="${stepX}" height="${plotHeight + padBottom}" fill="transparent" />
          ${isRecord ? `<text class="chart-bar-value" x="${xCenter.toFixed(1)}" y="${Math.max(11, barY - 5).toFixed(1)}">${item.pages}</text>` : ''}
          <rect class="chart-bar ${barClass} ${selectedClass}"
                x="${barX.toFixed(1)}" y="${barY.toFixed(1)}"
                width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}"
                rx="3.5" ry="3.5" />
          ${isToday ? `<circle cx="${xCenter.toFixed(1)}" cy="${svgHeight - 3}" r="2.2" fill="var(--green)" />` : ''}
          <text class="${labelClasses}" x="${xCenter.toFixed(1)}" y="${svgHeight - 8}">${item.day}</text>
        </g>
      `;
    }

    containerEl.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${svgWidth} ${svgHeight}" preserveAspectRatio="none" role="img" aria-label="Gráfico de barras de leitura diária">
        ${svgContent}
      </svg>
    `;

    // Atualiza tooltip para o dia selecionado (ou padrão)
    ChartRenderer.updateTooltip(tooltipEl, stats, selectedDay);

    // Eventos de clique/toque nas barras
    containerEl.querySelectorAll('.chart-bar-group').forEach((group) => {
      group.addEventListener('click', () => {
        const day = Number(group.dataset.day);
        onSelectDay(day);
      });
    });
  },

  updateTooltip(tooltipEl, stats, selectedDay) {
    const targetDay = selectedDay || (stats.recordDays[0] || 1);
    const dayInfo = stats.dailyTotals[targetDay - 1];
    if (!dayInfo) {
      tooltipEl.textContent = 'Selecione um dia no gráfico';
      return;
    }

    let tag = 'Sem leitura';
    if (dayInfo.pages > 0) {
      if (dayInfo.pages === stats.maxPages) {
        tag = 'Recorde do mês';
      } else if (dayInfo.pages === stats.minReadPages && stats.minReadPages < stats.maxPages) {
        tag = 'Menor leitura';
      } else {
        tag = 'Leitura registrada';
      }
    }

    tooltipEl.innerHTML = `
      <span>${DateUtils.formatDateBR(dayInfo.isoDate)} — <strong>${dayInfo.pages} pág(s)</strong></span>
      <span>${tag}</span>
    `;
  }
};

/* ==========================================================================
   5. UIController — Controle de Interface, Modais e Eventos
   ========================================================================== */
const UIController = (() => {
  const STATUS_LABELS = {
    reading: 'Lendo',
    completed: 'Concluído',
    want_to_read: 'Quero Ler'
  };

  const VIEW_TITLES = {
    dashboard: 'Meu resumo',
    books: 'Minha estante',
    history: 'Histórico'
  };

  // Estado volátil de navegação da UI
  const uiState = {
    activeTab: 'dashboard',
    bookFilter: 'all',
    selectedYear: DateUtils.currentYearMonth().year,
    selectedMonth: DateUtils.currentYearMonth().month,
    selectedChartDay: null
  };

  // Cache de elementos do DOM
  const el = {};

  function cacheElements() {
    // Auth & Conta
    el.authScreen = document.getElementById('auth-screen');
    el.appShell = document.getElementById('app-shell');
    el.authModeBtns = document.querySelectorAll('[data-auth-mode]');
    el.formLogin = document.getElementById('form-login');
    el.loginEmail = document.getElementById('login-email');
    el.loginPassword = document.getElementById('login-password');
    el.loginError = document.getElementById('login-error');
    el.formRegister = document.getElementById('form-register');
    el.registerName = document.getElementById('register-name');
    el.registerEmail = document.getElementById('register-email');
    el.registerPassword = document.getElementById('register-password');
    el.registerConfirm = document.getElementById('register-confirm');
    el.registerError = document.getElementById('register-error');
    el.accountAvatar = document.getElementById('account-avatar');
    el.accountName = document.getElementById('account-name');
    el.accountEmail = document.getElementById('account-email');
    el.btnLogout = document.getElementById('btn-logout');

    el.headerDateLabel = document.getElementById('header-date-label');
    el.headerViewTitle = document.getElementById('header-view-title');
    el.btnThemeToggle = document.getElementById('btn-theme-toggle');
    el.themeToggleIcon = document.getElementById('theme-toggle-icon');
    el.btnQuickAddBook = document.getElementById('btn-quick-add-book');

    el.tabViews = document.querySelectorAll('.tab-view');
    el.tabItems = document.querySelectorAll('.dock-item[data-tab]');
    el.btnDockAddBook = document.getElementById('btn-dock-add-book');

    // Dashboard (Meta + Streak + Stats)
    el.goalProgress = document.getElementById('goal-progress');
    el.goalRingPercent = document.getElementById('goal-ring-percent');
    el.goalNumbers = document.getElementById('goal-numbers');
    el.goalTarget = document.getElementById('goal-target');
    el.btnEditGoal = document.getElementById('btn-edit-goal');
    el.streakText = document.getElementById('streak-text');
    el.weekStrip = document.getElementById('week-strip');

    el.btnPrevMonth = document.getElementById('btn-prev-month');
    el.btnNextMonth = document.getElementById('btn-next-month');
    el.currentMonthLabel = document.getElementById('current-month-label');
    el.monthPickerInput = document.getElementById('month-picker-input');

    el.statTotalPages = document.getElementById('stat-total-pages');
    el.statDailyAvg = document.getElementById('stat-daily-avg');
    el.statAvgSub = document.getElementById('stat-avg-sub');
    el.statRecordPages = document.getElementById('stat-record-pages');
    el.statRecordDay = document.getElementById('stat-record-day');
    el.statZeroDays = document.getElementById('stat-zero-days');
    el.statMinDayNote = document.getElementById('stat-min-day-note');

    el.chartActiveDays = document.getElementById('chart-active-days');
    el.chartTooltip = document.getElementById('chart-tooltip');
    el.chartContainer = document.getElementById('chart-container');
    el.dashboardReadingList = document.getElementById('dashboard-reading-list');
    el.btnGoBooks = document.getElementById('btn-go-books');

    // Livros
    el.segmentBtns = document.querySelectorAll('.segment-btn');
    el.countAll = document.getElementById('count-all');
    el.countReading = document.getElementById('count-reading');
    el.countWant = document.getElementById('count-want');
    el.countCompleted = document.getElementById('count-completed');
    el.btnAddBook = document.getElementById('btn-add-book');
    el.booksList = document.getElementById('books-list');

    // Histórico & Backup
    el.sessionsList = document.getElementById('sessions-list');
    el.btnExportJson = document.getElementById('btn-export-json');
    el.inputImportJson = document.getElementById('input-import-json');

    // Modal Sessão
    el.modalSession = document.getElementById('modal-session');
    el.modalSessionTitle = document.getElementById('modal-session-title');
    el.formSession = document.getElementById('form-session');
    el.sessionId = document.getElementById('session-id');
    el.sessionBook = document.getElementById('session-book');
    el.sessionDate = document.getElementById('session-date');
    el.sessionPages = document.getElementById('session-pages');
    el.sessionMode = document.getElementById('session-mode');
    el.sessionPreview = document.getElementById('session-preview');
    el.sessionNote = document.getElementById('session-note');
    el.sessionPagesLabel = document.getElementById('session-pages-label');
    el.sessionShortcuts = document.getElementById('session-shortcuts');
    el.bookSearch = document.getElementById('book-search');
    el.quickPageChips = document.querySelectorAll('.quick-chip');

    // Modal Livro
    el.modalBook = document.getElementById('modal-book');
    el.modalBookTitle = document.getElementById('modal-book-title');
    el.formBook = document.getElementById('form-book');
    el.bookId = document.getElementById('book-id');
    el.bookTitle = document.getElementById('book-title');
    el.bookAuthor = document.getElementById('book-author');
    el.bookPages = document.getElementById('book-pages');
    el.bookStatus = document.getElementById('book-status');
    el.bookColor = document.getElementById('book-color');
    el.colorSwatches = document.querySelectorAll('#book-color-picker .color-swatch');

    el.celebrationLayer = document.getElementById('celebration-layer');
    el.toast = document.getElementById('toast');
  }

  /** Aplica o tema escolhido ('acid' | 'light' | 'sepia') ao documento */
  function applyTheme(theme) {
    const root = document.documentElement;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (theme === 'light') {
      root.setAttribute('data-theme', 'light');
      el.themeToggleIcon.textContent = '☀';
      el.btnThemeToggle.title = 'Tema: Claro';
      if (metaTheme) metaTheme.setAttribute('content', '#F5EEE8');
    } else if (theme === 'sepia') {
      root.setAttribute('data-theme', 'sepia');
      el.themeToggleIcon.textContent = '📖';
      el.btnThemeToggle.title = 'Tema: Sépia';
      if (metaTheme) metaTheme.setAttribute('content', '#ECD7C4');
    } else {
      root.removeAttribute('data-theme');
      el.themeToggleIcon.textContent = '☾';
      el.btnThemeToggle.title = 'Tema: Meia-noite';
      if (metaTheme) metaTheme.setAttribute('content', '#122324');
    }
  }

  /** Dispara efeito comemorativo leve com confete */
  function triggerCelebration() {
    const colors = ['#DB9F75', '#F9EEE4', '#545748', '#804012'];
    el.celebrationLayer.innerHTML = '';
    for (let i = 0; i < 28; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.backgroundColor = colors[i % colors.length];
      piece.style.animationDelay = `${(Math.random() * 0.35).toFixed(2)}s`;
      el.celebrationLayer.appendChild(piece);
    }
    setTimeout(() => {
      el.celebrationLayer.innerHTML = '';
    }, 2200);
  }

  function selectBookColor(color) {
    el.bookColor.value = color;
    el.colorSwatches.forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.color === color);
    });
  }

  let toastTimer = null;
  function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2800);
  }

  /** Escapa texto para evitar injeção de HTML ao renderizar títulos/autores */
  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function switchTab(tabName) {
    uiState.activeTab = tabName;
    el.headerViewTitle.textContent = VIEW_TITLES[tabName] || 'Meu Diário';

    el.tabViews.forEach((view) => {
      view.classList.toggle('is-active', view.id === `view-${tabName}`);
    });
    el.tabItems.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tabName);
    });
  }

  function openModal(modalEl) {
    modalEl.hidden = false;
  }

  function closeModal(modalEl) {
    if (modalEl === el.modalBook) coverRequest?.abort();
    modalEl.hidden = true;
  }

  let coverRequest;
  let selectedCover = null;
  let pendingPhoto;
  const coverControl = (id) => document.getElementById(id);

  function coverImage(id) {
    if (typeof id === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(id)) {
      return `<img class="catalog-cover" alt="" src="${id}">`;
    }
    if (!Number.isSafeInteger(id) || id <= 0) return '';
    return `<img class="catalog-cover" alt="" src="https://covers.openlibrary.org/b/id/${id}-M.jpg?default=false">`;
  }

  async function importCover(file) {
    if (!file) return;
    coverRequest?.abort();
    const request = new AbortController();
    coverRequest = pendingPhoto = request;
    const message = coverControl('cover-message');
    coverControl('cover-results').replaceChildren();
    message.textContent = 'Preparando a imagem…';
    const url = URL.createObjectURL(file);
    try {
      const photo = new Image();
      photo.src = url;
      await photo.decode();
      if (request.signal.aborted) return;
      const scale = Math.min(1, 320 / photo.width, 480 / photo.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(photo.width * scale));
      canvas.height = Math.max(1, Math.round(photo.height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(photo, 0, 0, canvas.width, canvas.height);
      selectCover(canvas.toDataURL('image/jpeg', 0.8));
      message.textContent = 'Imagem selecionada. Salve o livro para aplicar.';
    } catch {
      if (!request.signal.aborted) message.textContent = 'Não foi possível abrir a imagem. Tente um arquivo JPG ou PNG.';
    } finally {
      URL.revokeObjectURL(url);
      if (pendingPhoto === request) pendingPhoto = null;
    }
  }

  function selectCover(id) {
    selectedCover = id;
    coverControl('cover-preview').innerHTML = coverImage(id);
    coverControl('remove-cover').hidden = !id;
    coverControl('cover-results').replaceChildren();
  }

  async function searchCovers() {
    coverRequest?.abort();
    const request = new AbortController();
    coverRequest = request;
    const message = coverControl('cover-message');
    const results = coverControl('cover-results');
    results.replaceChildren();
    const title = el.bookTitle.value.trim();
    if (!title) {
      message.textContent = 'Digite o título do livro para buscar a capa.';
      el.bookTitle.focus();
      return;
    }
    message.textContent = 'Buscando capas na Open Library…';
    const params = new URLSearchParams({ title, lang: 'pt', fields: 'title,author_name,cover_i,editions,editions.title,editions.cover_i', limit: '12' });
    if (el.bookAuthor.value.trim()) params.set('author', el.bookAuthor.value.trim());
    const timeout = setTimeout(() => request.abort('timeout'), 15000);
    try {
      const response = await fetch(`https://openlibrary.org/search.json?${params}`, { signal: request.signal });
      if (!response.ok) throw new Error();
      const { docs } = await response.json();
      if (request.signal.aborted) return;
      const seen = new Set();
      for (const work of docs) {
        for (const item of [...(work.editions?.docs || []), work]) {
          const image = coverImage(item.cover_i);
          if (!image || seen.has(item.cover_i)) continue;
          seen.add(item.cover_i);
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'cover-option';
          button.innerHTML = image;
          const caption = document.createElement('span');
          caption.textContent = [item.title, work.author_name?.join(', ')].filter(Boolean).join(' · ');
          button.append(caption);
          button.addEventListener('click', () => {
            selectCover(item.cover_i);
            message.textContent = 'Capa selecionada. Salve o livro para aplicar.';
            coverControl('remove-cover').focus();
          });
          results.append(button);
        }
      }
      message.textContent = seen.size ? 'Escolha a capa do seu livro.' : 'Nenhuma capa encontrada. Tente outro título ou ajuste o autor.';
    } catch {
      if (coverRequest === request && (!request.signal.aborted || request.signal.reason === 'timeout')) {
        message.textContent = 'Não foi possível buscar as capas. Confira a conexão e tente novamente.';
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Abre modal para cadastrar ou editar livro */
  function openBookModal(book = null) {
    coverRequest?.abort();
    selectCover(book?.coverPhoto || book?.coverId || null);
    document.querySelector('.cover-alternatives').open = false;
    coverControl('cover-message').textContent = '';
    if (book) {
      el.modalBookTitle.textContent = 'Editar Livro';
      el.bookId.value = book.id;
      el.bookTitle.value = book.title;
      el.bookAuthor.value = book.author;
      el.bookPages.value = book.totalPages;
      el.bookStatus.value = book.status;
      selectBookColor(book.color || 'indigo');
    } else {
      el.modalBookTitle.textContent = 'Novo Livro';
      el.formBook.reset();
      el.bookId.value = '';
      el.bookStatus.value = 'reading';
      selectBookColor('indigo');
    }
    openModal(el.modalBook);
  }

  /** Abre modal para registrar ou editar sessão de leitura */
  function pagesBeforeSession(data) {
    const editIndex = data.sessions.findIndex((item) => item.id === el.sessionId.value);
    return data.sessions.reduce((sum, item, index) => {
      const earlier = item.date < el.sessionDate.value ||
        (item.date === el.sessionDate.value && (editIndex < 0 || index < editIndex));
      return earlier && index !== editIndex && item.bookId === el.sessionBook.value ? sum + Number(item.pages) : sum;
    }, 0);
  }

  function refreshSessionPages() {
    const positionMode = el.sessionMode.value === 'position';
    const data = StorageService.load();
    const book = data.books.find((item) => item.id === el.sessionBook.value);
    const previous = pagesBeforeSession(data);
    el.sessionPagesLabel.textContent = positionMode ? 'Página em que parei' : 'Páginas lidas';
    el.sessionPages.min = positionMode ? previous + 1 : 1;
    el.sessionPages.max = positionMode ? book?.totalPages || 20000 : 20000;
    el.sessionPages.placeholder = positionMode ? String(previous + 1) : 'Ex: 25';
    el.sessionShortcuts.hidden = positionMode;
    el.sessionPreview.hidden = !positionMode;
    const value = Number(el.sessionPages.value);
    const pages = positionMode ? value - previous : value;
    if (positionMode) {
      let message = `Página anterior: ${previous}.`;
      if (previous >= book?.totalPages) message = 'Todas as páginas já foram registradas até essa data.';
      else if (el.sessionPages.value && el.sessionPages.validity.valid) {
        message += ` Nesta sessão: ${pages} ${pages === 1 ? 'página lida' : 'páginas lidas'}.`;
      } else if (el.sessionPages.value) message += ` Informe uma página entre ${previous + 1} e ${book.totalPages}.`;
      el.sessionPreview.textContent = message;
    }
    return pages;
  }

  function openSessionModal(session = null, preselectedBookId = null) {
    const data = StorageService.load();
    if (data.books.length === 0) {
      showToast('Cadastre um livro primeiro para registrar sua leitura.');
      switchTab('books');
      openBookModal();
      return;
    }

    // Popula o <select> de livros priorizando os que estão com status "Lendo"
    const sortedBooks = [...data.books].sort((a, b) => {
      const order = { reading: 0, want_to_read: 1, completed: 2 };
      return (order[a.status] ?? 9) - (order[b.status] ?? 9);
    });

    el.sessionBook.innerHTML = sortedBooks
      .map((b) => `<option value="${b.id}">${escapeHTML(b.title)} (${STATUS_LABELS[b.status]})</option>`)
      .join('');

    if (session) {
      el.modalSessionTitle.textContent = 'Editar Leitura';
      el.sessionId.value = session.id;
      el.sessionBook.value = session.bookId;
      el.sessionDate.value = session.date;
      el.sessionPages.value = session.pages;
    } else {
      el.modalSessionTitle.textContent = 'Registrar Leitura';
      el.sessionId.value = '';
      if (preselectedBookId) {
        el.sessionBook.value = preselectedBookId;
      }
      el.sessionDate.value = DateUtils.todayISO();
      el.sessionPages.value = '';
    }

    el.sessionMode.value = session?.mode === 'position' ? 'position' : 'count';
    if (el.sessionMode.value === 'position') {
      el.sessionPages.value = pagesBeforeSession(data) + Number(session.pages);
    }
    document.getElementById('session-history').hidden = Boolean(session) || !data.sessions.length;
    el.sessionNote.value = session?.note || '';
    refreshSessionPages();
    openModal(el.modalSession);
  }

  /** Renderiza toda a aplicação com os dados atuais */
  function renderAll() {
    const data = StorageService.load();
    renderDashboard(data);
    renderBooks(data);
    renderHistory(data);
  }

  function renderDashboard(data) {
    const { selectedYear, selectedMonth } = uiState;

    el.currentMonthLabel.textContent = DateUtils.formatMonthYear(selectedYear, selectedMonth);
    el.monthPickerInput.value = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

    const stats = Analytics.computeMonthlyStats(data.sessions, selectedYear, selectedMonth);
    const reward = Analytics.readingRewards(data.sessions, el.monthPickerInput.value);
    document.getElementById('xp-level').textContent = `Nível ${reward.level}`;
    document.getElementById('xp-total').textContent = reward.totalXP.toLocaleString('pt-BR');
    const filledBooks = 5 - reward.nextRewardPages;
    document.getElementById('reward-books').innerHTML = Array.from({ length: 5 }, (_, index) =>
      `<svg viewBox="0 0 32 26" focusable="false" fill="${index < filledBooks ? 'currentColor' : 'none'}"
        stroke="currentColor" stroke-width="2" stroke-linejoin="round">
        <path d="M16 6Q10 1 2 3v18q8-2 14 3 6-5 14-3V3q-8-2-14 3Z"/><path d="M16 6v18"/>
      </svg>`
    ).join('');
    document.getElementById('xp-step').textContent = `${reward.levelProgress} de 100 XP para o nível ${reward.level + 1}`;
    document.getElementById('xp-next').textContent = `${reward.nextRewardPages === 1 ? 'Falta 1 página' : `Faltam ${reward.nextRewardPages} páginas`} para +10 XP.`;
    document.getElementById('xp-month').textContent = `${reward.monthlyXP} XP`;
    const streak = Analytics.computeStreak(data.sessions);

    // Atualiza Anel de Meta Mensal (Activity Ring) e Sequência (Streak)
    const monthlyGoal = data.settings?.monthlyGoal || 300;
    const goalPercent = Math.min(100, Math.round((stats.totalPages / monthlyGoal) * 100));
    el.goalProgress.value = goalPercent;
    el.goalRingPercent.textContent = `${goalPercent}%`;
    el.goalNumbers.textContent = stats.totalPages.toLocaleString('pt-BR');
    el.goalTarget.textContent = `de ${monthlyGoal.toLocaleString('pt-BR')} ${monthlyGoal === 1 ? 'página' : 'páginas'}`;
    el.streakText.textContent =
      streak === 0
        ? 'Esta semana'
        : streak === 1
          ? '1 dia seguido'
          : `${streak} dias seguidos`;

    // Renderiza Faixa "Sua Semana" (Seg a Dom)
    const weekDays = Analytics.computeCurrentWeek(data.sessions);
    el.weekStrip.innerHTML = weekDays
      .map(
        (d) =>
          `<span class="week-day-dot ${d.hasReading ? 'is-active' : ''} ${d.isToday ? 'is-today' : ''}" title="${DateUtils.formatDateBR(d.iso)}">${d.label}</span>`
      )
      .join('');

    // Atualiza cards de resumo
    el.statTotalPages.textContent = stats.totalPages.toLocaleString('pt-BR');
    el.statDailyAvg.textContent = stats.dailyAverage.toFixed(1).replace('.', ',');
    el.statAvgSub.textContent = `páginas/dia · ${stats.divisorDays}d`;

    if (stats.maxPages > 0) {
      el.statRecordPages.textContent = `${stats.maxPages} pág${stats.maxPages > 1 ? 's' : ''}`;
      el.statRecordDay.textContent =
        stats.recordDays.length === 1
          ? `dia ${stats.recordDays[0]}`
          : `dias ${stats.recordDays.join(', ')}`;
    } else {
      el.statRecordPages.textContent = '—';
      el.statRecordDay.textContent = 'sem registros';
    }

    el.statZeroDays.textContent = stats.zeroDaysCount;
    el.statMinDayNote.textContent =
      stats.activeDaysCount > 0 && stats.minReadPages < stats.maxPages
        ? `menor leitura: ${stats.minReadPages} pág(s)`
        : '';

    el.chartActiveDays.textContent = `${stats.activeDaysCount} dia${stats.activeDaysCount === 1 ? '' : 's'} ativo${stats.activeDaysCount === 1 ? '' : 's'}`;

    // Renderiza gráfico SVG interativo
    ChartRenderer.render(
      el.chartContainer,
      el.chartTooltip,
      stats,
      uiState.selectedChartDay,
      (clickedDay) => {
        uiState.selectedChartDay = clickedDay;
        renderDashboard(StorageService.load());
      }
    );

    // Renderiza resumo dos livros "Lendo Agora"
    const readingNow = data.books.filter((b) => b.status === 'reading');
    if (readingNow.length === 0) {
      el.dashboardReadingList.innerHTML =
        '<p class="empty-state">Nenhum livro marcado como "Lendo" no momento.</p>';
    } else {
      el.dashboardReadingList.innerHTML = readingNow
        .slice(0, 3)
        .map((book) => buildBookProgressHTML(data, book, false))
        .join('');
    }
  }

  /** Monta o HTML de um card de livro com mini-capa colorida, previsão e barra de progresso */
  function buildBookProgressHTML(data, book, includeActions = true) {
    const pagesRead = StorageService.getBookPagesRead(data, book.id);
    const percent = book.totalPages > 0 ? Math.min(100, Math.round((pagesRead / book.totalPages) * 100)) : 0;
    const isDone = book.status === 'completed' || percent >= 100;
    const coverColor = book.color || 'indigo';
    const initial = (book.title || '?').trim().charAt(0).toUpperCase();

    const notes = includeActions ? data.sessions
      .filter((session) => session.bookId === book.id && session.note)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || '')) : [];
    const notesHTML = notes.length ? `<details class="book-notes">
      <summary>Anotações (${notes.length})</summary>
      <ol>${notes.map((s) => `<li><small>${escapeHTML(DateUtils.formatDateBR(s.date))}</small>
        <p class="reading-note">${escapeHTML(s.note)}</p></li>`).join('')}</ol>
    </details>` : '';

    // Previsão de término baseada no ritmo médio por dia ativo
    const remaining = Math.max(0, book.totalPages - pagesRead);
    const pace = Analytics.computePacePerActiveDay(data.sessions);
    let forecastHTML = '';
    if (!isDone && remaining > 0) {
      if (pace > 0) {
        const estDays = Math.max(1, Math.ceil(remaining / pace));
        forecastHTML = `<p class="book-forecast">Faltam ${remaining} págs · ~${estDays} dia${estDays > 1 ? 's' : ''} no seu ritmo</p>`;
      } else {
        forecastHTML = `<p class="book-forecast">Faltam ${remaining} págs</p>`;
      }
    }

    return `
      <article class="${includeActions ? 'card ' : ''}book-card" data-book-id="${book.id}">
        <div class="book-top">
          <div class="book-main-row">
            <div class="book-cover-mini book-cover--${coverColor}" aria-hidden="true">${escapeHTML(initial)}${coverImage(book.coverPhoto || book.coverId)}</div>
            <div>
              <h3 class="book-title">${escapeHTML(book.title)}</h3>
              <p class="book-author">${escapeHTML(book.author)}</p>
              ${forecastHTML}
            </div>
          </div>
          <span class="status-pill status-pill--${book.status}">${STATUS_LABELS[book.status]}</span>
        </div>

        <div>
          <div class="progress-meta">
            <span>${pagesRead} de ${book.totalPages} págs</span>
            <span>${percent}%</span>
          </div>
          <div class="progress-track" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100">
            <div class="progress-fill ${isDone ? 'progress-fill--done' : ''}" style="width: ${percent}%"></div>
          </div>
        </div>

        ${notesHTML}
        ${
          includeActions
            ? `<div class="card-actions">
                <button type="button" class="text-action-btn" data-action="quick-log" data-id="${book.id}">Registrar leitura</button>
                <details class="book-options"><summary>Opções</summary><div>
                <button type="button" class="text-action-btn" data-action="edit-book" data-id="${book.id}">Editar</button>
                <button type="button" class="text-action-btn text-action-btn--danger" data-action="delete-book" data-id="${book.id}">Excluir</button>
                </div></details>
              </div>`
            : `<div class="card-actions">
                <button type="button" class="text-action-btn" data-action="quick-log" data-id="${book.id}">+ Registrar leitura</button>
              </div>`
        }
      </article>
    `;
  }

  function renderBooks(data) {
    // Atualiza contagens dos chips estilo EduWave
    el.countAll.textContent = data.books.length;
    el.countReading.textContent = data.books.filter((b) => b.status === 'reading').length;
    el.countWant.textContent = data.books.filter((b) => b.status === 'want_to_read').length;
    el.countCompleted.textContent = data.books.filter((b) => b.status === 'completed').length;

    const normalize = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const query = normalize(el.bookSearch.value.trim());
    const filtered = data.books.filter((book) =>
      (uiState.bookFilter === 'all' || book.status === uiState.bookFilter) &&
      (normalize(book.title).includes(query) || normalize(book.author).includes(query))
    );

    const featured = !query && uiState.bookFilter === 'all' && filtered.find((book) => book.status === 'reading');
    document.getElementById('shelf-feature').hidden = !featured;
    document.getElementById('shelf-current').innerHTML = featured ? buildBookProgressHTML(data, featured, true) : '';
    if (query && !filtered.length) {
      el.booksList.innerHTML = '<p class="card empty-state-box" role="status">Nenhum livro encontrado. Tente outro título, autor ou filtro.</p>';
      return;
    }

    if (filtered.length === 0) {
      el.booksList.innerHTML = `
        <div class="card empty-state-box">
          <div class="empty-state-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          </div>
          <h3 class="empty-state-title">Nenhum livro por aqui</h3>
          <p class="empty-state-desc">Cadastre os livros que você está lendo ou quer ler para acompanhar seu progresso.</p>
          <button type="button" class="btn-secondary-pill" id="btn-empty-add-book">+ Cadastrar Livro</button>
        </div>
      `;
      document.getElementById('btn-empty-add-book')?.addEventListener('click', () => openBookModal());
      return;
    }

    el.booksList.innerHTML = filtered.filter((book) => book !== featured)
      .map((book) => buildBookProgressHTML(data, book, true))
      .join('');
  }

  function renderHistory(data) {
    if (data.sessions.length === 0) {
      el.sessionsList.innerHTML = `
        <div class="empty-state-box">
          <div class="empty-state-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>
          </div>
          <h3 class="empty-state-title">Nenhuma leitura registrada</h3>
          <p class="empty-state-desc">Registre suas páginas lidas hoje para começar a preencher seu diário e gráfico mensal.</p>
        </div>
      `;
      return;
    }

    const booksMap = new Map(data.books.map((b) => [b.id, b]));

    // Ordenação cronológica decrescente (mais recentes primeiro)
    const sorted = [...data.sessions].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    const todayISO = DateUtils.todayISO();
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayISO = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;

    const groups = { Hoje: [], Ontem: [], Anteriores: [] };
    for (const s of sorted) {
      if (s.date === todayISO) groups.Hoje.push(s);
      else if (s.date === yesterdayISO) groups.Ontem.push(s);
      else groups.Anteriores.push(s);
    }

    let html = '';
    for (const [groupName, items] of Object.entries(groups)) {
      if (items.length === 0) continue;
      html += `<h3 class="history-group-title">${groupName}</h3>`;
      html += items
        .map((session) => {
          const book = booksMap.get(session.bookId);
          const bookTitle = book ? book.title : 'Livro removido';
          const coverColor = book?.color || 'graphite';
          const initial = bookTitle.trim().charAt(0).toUpperCase();
          return `
            <div class="session-row">
              <div class="session-left">
                <div class="book-cover-mini book-cover-mini--sm book-cover--${coverColor}" aria-hidden="true">${escapeHTML(initial)}${coverImage(book?.coverPhoto || book?.coverId)}</div>
                <div class="session-info">
                  <p class="session-book">${escapeHTML(bookTitle)}</p>
                  <p class="session-meta">${DateUtils.formatDateBR(session.date)}</p>
                  ${session.note ? `<p class="reading-note">${escapeHTML(session.note)}</p>` : ''}
                </div>
              </div>
              <div class="session-right">
                <span class="session-pages-badge">+${session.pages} págs</span>
                <button type="button" class="text-action-btn" data-action="edit-session" data-id="${session.id}">Editar</button>
                <button type="button" class="text-action-btn text-action-btn--danger" data-action="delete-session" data-id="${session.id}">Excluir</button>
              </div>
            </div>
          `;
        })
        .join('');
    }

    el.sessionsList.innerHTML = html;
  }

  /** Muda o mês selecionado (+1 ou -1) */
  function changeMonth(delta) {
    let m = uiState.selectedMonth + delta;
    let y = uiState.selectedYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    uiState.selectedMonth = m;
    uiState.selectedYear = y;
    uiState.selectedChartDay = null;
    renderDashboard(StorageService.load());
  }

  function switchAuthMode(mode) {
    const isLogin = mode === 'login';
    el.formLogin.hidden = !isLogin;
    el.formRegister.hidden = isLogin;
    el.loginError.hidden = true;
    el.registerError.hidden = true;
    el.authModeBtns.forEach((btn) => {
      const active = btn.dataset.authMode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  /** Sincroniza exibição entre tela de Login/Cadastro e o App principal */
  function syncAuthView() {
    const user = AuthService.getCurrentUser();
    if (!user) {
      el.authScreen.hidden = false;
      el.appShell.hidden = true;
      applyTheme('acid');
      return;
    }

    el.authScreen.hidden = true;
    el.appShell.hidden = false;

    const firstName = user.name.split(' ')[0];
    el.headerDateLabel.textContent = `Olá, ${firstName}! · ${DateUtils.formatTodayHeader()}`;
    el.accountAvatar.textContent = firstName.charAt(0).toUpperCase();
    el.accountName.textContent = user.name;
    el.accountEmail.textContent = user.email;

    applyTheme(StorageService.load().settings.theme);
    switchTab('dashboard');
    renderAll();
  }

  /** Vincula todos os event listeners da aplicação */
  function bindEvents() {
    // Alternância entre Entrar e Criar Conta
    el.authModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchAuthMode(btn.dataset.authMode));
    });

    // Submit Login
    el.formLogin.addEventListener('submit', async (e) => {
      e.preventDefault();
      el.loginError.hidden = true;
      try {
        await AuthService.login({
          email: el.loginEmail.value,
          password: el.loginPassword.value
        });
        el.formLogin.reset();
        syncAuthView();
        showToast('Bem-vindo de volta!');
      } catch (err) {
        el.loginError.textContent = err.message;
        el.loginError.hidden = false;
      }
    });

    // Submit Cadastro
    el.formRegister.addEventListener('submit', async (e) => {
      e.preventDefault();
      el.registerError.hidden = true;
      if (el.registerPassword.value !== el.registerConfirm.value) {
        el.registerError.textContent = 'As senhas não coincidem.';
        el.registerError.hidden = false;
        return;
      }
      try {
        await AuthService.register({
          name: el.registerName.value,
          email: el.registerEmail.value,
          password: el.registerPassword.value
        });
        el.formRegister.reset();
        syncAuthView();
        showToast('Conta criada com sucesso!');
      } catch (err) {
        el.registerError.textContent = err.message;
        el.registerError.hidden = false;
      }
    });

    // Logout
    el.btnLogout.addEventListener('click', () => {
      el.bookSearch.value = '';
      AuthService.logout();
      switchAuthMode('login');
      syncAuthView();
      showToast('Você saiu da sua conta.');
    });
    // Navegação por abas
    el.tabItems.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    el.btnDockAddBook?.addEventListener('click', () => openBookModal());

    el.btnGoBooks.addEventListener('click', () => switchTab('books'));

    // Botões principais de ação
    el.btnQuickAddBook.addEventListener('click', () => openBookModal());
    document.getElementById('dashboard-history').addEventListener('click', () => switchTab('history'));
    document.getElementById('session-history').addEventListener('click', () => {
      closeModal(el.modalSession);
      switchTab('history');
    });
    el.btnAddBook.addEventListener('click', () => openBookModal());
    coverControl('find-cover').addEventListener('click', searchCovers);
    coverControl('web-cover').addEventListener('click', () => {
      if (!el.bookTitle.value.trim()) {
        coverControl('cover-message').textContent = 'Digite o título do livro para buscar a capa.';
        el.bookTitle.focus();
        return;
      }
      const query = [el.bookTitle.value.trim(), el.bookAuthor.value.trim(), 'capa do livro'].filter(Boolean).join(' ');
      const params = new URLSearchParams({ tbm: 'isch', q: query });
      window.open(`https://www.google.com/search?${params}`, '_blank', 'noopener,noreferrer');
    });
    const fileInput = coverControl('cover-file');
    coverControl('choose-cover').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      importCover(fileInput.files[0]);
      fileInput.value = '';
    });
    coverControl('remove-cover').addEventListener('click', () => {
      coverRequest?.abort();
      selectCover(null);
      coverControl('cover-message').textContent = 'Capa removida. Salve o livro para aplicar.';
      coverControl('find-cover').focus();
    });
    document.addEventListener('error', (event) => {
      const img = event.target;
      if (!img.matches?.('img.catalog-cover')) return;
      const option = img.closest('.cover-option');
      if (option) {
        option.remove();
        if (!coverControl('cover-results').childElementCount) coverControl('cover-message').textContent = 'As capas não carregaram. Tente novamente.';
      } else {
        if (img.parentElement?.id === 'cover-preview') coverControl('cover-message').textContent = 'A prévia da capa está indisponível.';
        img.remove();
      }
    }, true);

    // Alternar Tema (Meia-noite -> Claro -> Sépia)
    el.btnThemeToggle.addEventListener('click', () => {
      const order = ['acid', 'light', 'sepia'];
      const current = StorageService.load().settings.theme;
      const next = order[(order.indexOf(current) + 1) % order.length];
      StorageService.updateSettings({ theme: next });
      applyTheme(next);
      const labels = {
        acid: 'Tema: Meia-noite',
        light: 'Tema: Claro',
        sepia: 'Tema: Sépia'
      };
      showToast(labels[next]);
    });

    el.sessionMode.addEventListener('change', () => {
      el.sessionPages.value = '';
      refreshSessionPages();
    });
    el.sessionPages.addEventListener('input', refreshSessionPages);
    el.sessionBook.addEventListener('change', refreshSessionPages);
    el.sessionDate.addEventListener('input', refreshSessionPages);
    el.bookSearch.addEventListener('input', () => renderBooks(StorageService.load()));

    // Chips de atalho rápido para somar páginas no modal de leitura
    el.quickPageChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const add = Number(chip.dataset.addPages || 0);
        const current = Number(el.sessionPages.value || 0);
        el.sessionPages.value = String(current + add);
      });
    });

    // Editar Meta Mensal
    el.btnEditGoal.addEventListener('click', () => {
      const currentGoal = StorageService.load().settings.monthlyGoal;
      const input = prompt('Defina sua meta de páginas para o mês:', String(currentGoal));
      if (input === null) return;
      const parsed = Number(input);
      if (!Number.isFinite(parsed) || parsed < 1) {
        showToast('Informe um número válido maior que zero.');
        return;
      }
      StorageService.updateSettings({ monthlyGoal: Math.round(parsed) });
      renderDashboard(StorageService.load());
      showToast('Meta mensal atualizada!');
    });

    // Seletor de cor da capa do livro
    el.colorSwatches.forEach((btn) => {
      btn.addEventListener('click', () => selectBookColor(btn.dataset.color));
    });

    // Seletor de mês/ano
    el.btnPrevMonth.addEventListener('click', () => changeMonth(-1));
    el.btnNextMonth.addEventListener('click', () => changeMonth(1));
    el.monthPickerInput.addEventListener('change', (e) => {
      if (!e.target.value) return;
      const [y, m] = e.target.value.split('-').map(Number);
      uiState.selectedYear = y;
      uiState.selectedMonth = m;
      uiState.selectedChartDay = null;
      renderDashboard(StorageService.load());
    });

    // Filtro de livros (Segmented Control)
    el.segmentBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.bookFilter = btn.dataset.filter;
        el.segmentBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderBooks(StorageService.load());
      });
    });

    // Delegação de eventos nos cards de "Lendo Agora" do Dashboard
    el.dashboardReadingList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="quick-log"]');
      if (btn) openSessionModal(null, btn.dataset.id);
    });

    // Delegação de eventos na lista de livros (Registrar / Editar / Excluir)
    document.getElementById('view-books').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const { action, id } = btn.dataset;
      const data = StorageService.load();

      if (action === 'quick-log') {
        openSessionModal(null, id);
      } else if (action === 'edit-book') {
        const book = data.books.find((b) => b.id === id);
        if (book) openBookModal(book);
      } else if (action === 'delete-book') {
        const book = data.books.find((b) => b.id === id);
        if (book && confirm(`Excluir "${book.title}" e todas as suas sessões de leitura?`)) {
          StorageService.deleteBook(id);
          renderAll();
          showToast('Livro excluído.');
        }
      }
    });

    // Delegação de eventos no histórico de sessões (Editar / Excluir)
    el.sessionsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const { action, id } = btn.dataset;
      const data = StorageService.load();

      if (action === 'edit-session') {
        const session = data.sessions.find((s) => s.id === id);
        if (session) openSessionModal(session);
      } else if (action === 'delete-session') {
        if (confirm('Excluir este registro de leitura?')) {
          StorageService.deleteSession(id);
          renderAll();
          showToast('Registro excluído.');
        }
      }
    });

    // Fechar modais
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modal = document.getElementById(btn.dataset.closeModal);
        if (modal) closeModal(modal);
      });
    });

    [el.modalBook, el.modalSession].forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });

    // Submissão do formulário de Livro
    el.formBook.addEventListener('submit', (e) => {
      e.preventDefault();
      const totalPages = Number(el.bookPages.value);
      if (!el.bookTitle.value.trim() || !el.bookAuthor.value.trim() || totalPages < 1) {
        showToast('Preencha todos os campos corretamente.');
        return;
      }

      const isEdit = Boolean(el.bookId.value);
      if (pendingPhoto && !pendingPhoto.signal.aborted) {
        showToast('Aguarde a prévia da imagem antes de salvar.');
        return;
      }
      try {
        StorageService.upsertBook({
          id: el.bookId.value || null,
          title: el.bookTitle.value,
          author: el.bookAuthor.value,
          totalPages,
          status: el.bookStatus.value,
          color: el.bookColor.value,
          coverId: Number.isSafeInteger(selectedCover) ? selectedCover : null,
          coverPhoto: typeof selectedCover === 'string' ? selectedCover : undefined
        });
      } catch (err) {
        if (err.name !== 'QuotaExceededError') throw err;
        showToast('Armazenamento cheio. Remova a foto ou escolha uma capa do catálogo.');
        return;
      }

      closeModal(el.modalBook);
      renderAll();
      showToast(isEdit ? 'Livro atualizado!' : 'Livro cadastrado!');
    });

    // Submissão do formulário de Sessão de Leitura
    el.formSession.addEventListener('submit', (e) => {
      e.preventDefault();
      const pages = refreshSessionPages();
      if (!el.formSession.reportValidity()) return;
      if (!el.sessionBook.value || !el.sessionDate.value || pages < 1) {
        showToast('Informe o livro, a data e as páginas lidas.');
        return;
      }

      const prevData = StorageService.load();
      const [sYear, sMonth, sDay] = el.sessionDate.value.split('-').map(Number);
      const prevStats = Analytics.computeMonthlyStats(prevData.sessions, sYear, sMonth);
      const monthlyGoal = prevData.settings?.monthlyGoal || 300;
      const wasGoalMet = prevStats.totalPages >= monthlyGoal;

      const isEdit = Boolean(el.sessionId.value);
      const { data: newData, autoCompletedBookTitle } = StorageService.upsertSession({
        id: el.sessionId.value || null,
        bookId: el.sessionBook.value,
        date: el.sessionDate.value,
        mode: el.sessionMode.value,
        note: el.sessionNote.value,
        pages
      });

      const newStats = Analytics.computeMonthlyStats(newData.sessions, sYear, sMonth);
      const isGoalNowMet = newStats.totalPages >= monthlyGoal;

      // Atualiza o gráfico para o mês da sessão registrada, se necessário
      uiState.selectedYear = sYear;
      uiState.selectedMonth = sMonth;
      uiState.selectedChartDay = sDay;

      closeModal(el.modalSession);
      renderAll();

      const monthKey = el.sessionDate.value.slice(0, 7);
      const previous = Analytics.readingRewards(prevData.sessions, monthKey);
      const current = Analytics.readingRewards(newData.sessions, monthKey);
      const gained = current.totalXP - previous.totalXP;
      const messages = [];
      if (autoCompletedBookTitle) messages.push(`“${autoCompletedBookTitle}” concluído!`);
      if (!wasGoalMet && isGoalNowMet) messages.push('Meta mensal atingida!');
      if (gained > 0) messages.push(`+${gained} XP!`);
      if (current.level > previous.level) messages.push(`Você chegou ao nível ${current.level}!`);
      if (autoCompletedBookTitle || (!wasGoalMet && isGoalNowMet) || current.level > previous.level) triggerCelebration();
      showToast(messages.join(' ') || (isEdit ? 'Leitura atualizada!' : 'Leitura registrada!'));
    });

    // Exportar Backup JSON
    el.btnExportJson.addEventListener('click', () => {
      const jsonStr = StorageService.exportJSON();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `meu-diario-leitura-${DateUtils.todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Backup JSON exportado!');
    });

    // Importar Backup JSON
    el.inputImportJson.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const restored = StorageService.importJSON(text);
        applyTheme(restored.settings.theme);
        uiState.selectedChartDay = null;
        renderAll();
        showToast('Backup importado com sucesso!');
      } catch (err) {
        showToast('Arquivo inválido. Selecione um JSON exportado pelo app.');
      } finally {
        e.target.value = '';
      }
    });
  }

  /** Registra o Service Worker para suporte offline */
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Falha ao registrar Service Worker:', err);
        });
      });
    }
  }

  function init() {
    cacheElements();
    bindEvents();
    syncAuthView();
    registerServiceWorker();
  }

  return { init };
})();

document.addEventListener('DOMContentLoaded', UIController.init);
