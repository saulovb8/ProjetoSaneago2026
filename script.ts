"use strict";

const BASE_PRICE: number = 497.00;
const UPSELL_PRICE: number = 49.90;
const DOWNSELL_PRICE: number = 29.90;
const MAX_INSTALLMENTS: number = 12;
const INSTALLMENT_RATE: number = 0.0179; // juros de 1,79% a.m. (Tabela Price): 12x de R$ 46,39 sobre R$ 497,00

let isUpsellSelected: boolean = false;
let isDownsellAccepted: boolean = false;
let hasSeenDownsell: boolean = false;
type PaymentMethod = "card" | "pix" | "boleto";

interface PaymentMethodConfig {
  tab: string;
  panel: string;
  submit: string;
  label: string;
}

let currentPaymentMethod: PaymentMethod = "card"; // "card", "pix" ou "boleto"

// Cada forma de pagamento: aba, painel, texto do botão e nome exibido
const PAYMENT_METHODS: Record<PaymentMethod, PaymentMethodConfig> = {
  card: {
    tab: "btnMethodCard",
    panel: "cardFields",
    submit: '<i class="fa-solid fa-lock"></i> FINALIZAR PAGAMENTO COM CARTÃO',
    label: "Cartão de Crédito"
  },
  pix: {
    tab: "btnMethodPix",
    panel: "pixFields",
    submit: '<i class="fa-brands fa-pix"></i> GERAR PAGAMENTO PIX',
    label: "PIX"
  },
  boleto: {
    tab: "btnMethodBoleto",
    panel: "boletoFields",
    submit: '<i class="fa-solid fa-barcode"></i> GERAR BOLETO BANCÁRIO',
    label: "Boleto Bancário"
  }
};

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

// Trava a rolagem da página enquanto algum modal estiver aberto
function syncBodyScrollLock(): void {
  const anyOpen = document.querySelector(".modal-overlay:not(.hidden)");
  document.body.classList.toggle("modal-open", Boolean(anyOpen));
}

function showModal(id: string): void {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("hidden");
  syncBodyScrollLock();
}

function hideModal(id: string): void {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add("hidden");
  syncBodyScrollLock();
}

function openCheckoutModal(): void {
  const modal = document.getElementById("checkoutModal");
  if (!modal) return;

  isUpsellSelected = false;
  isDownsellAccepted = false;
  hasSeenDownsell = false;

  const checkbox = document.getElementById("upsellCheckbox") as HTMLInputElement | null;
  if (checkbox) checkbox.checked = false;

  const installmentsSelect = document.getElementById("installmentsSelect") as HTMLSelectElement | null;
  if (installmentsSelect) installmentsSelect.value = "1";

  switchPaymentMethod("card");
  toggleUpsell();
  showModal("checkoutModal");

  const firstInput = modal.querySelector<HTMLInputElement>("input");
  if (firstInput && window.matchMedia("(min-width: 640px)").matches) {
    setTimeout(() => firstInput.focus(), 150);
  }
}

function closeCheckoutModal(): void {
  hideModal("checkoutModal");
}

// Alterna entre as abas Cartão / PIX / Boleto e atualiza o botão de envio
function switchPaymentMethod(method: string): void {
  currentPaymentMethod = (method in PAYMENT_METHODS ? method : "card") as PaymentMethod;

  Object.entries(PAYMENT_METHODS).forEach(([key, config]) => {
    const isActive = key === currentPaymentMethod;
    const tab = document.getElementById(config.tab);
    const panel = document.getElementById(config.panel);

    if (tab) {
      tab.classList.toggle("is-active", isActive);
      tab.setAttribute("aria-pressed", String(isActive));
    }
    if (panel) panel.classList.toggle("hidden", !isActive);
  });

  // Campos do cartão só são obrigatórios com a aba Cartão ativa
  document.querySelectorAll<HTMLInputElement>("[data-card-required]").forEach(input => {
    input.required = currentPaymentMethod === "card";
  });

  const submitBtn = document.getElementById("submitButton") as HTMLButtonElement | null;
  if (submitBtn) submitBtn.innerHTML = PAYMENT_METHODS[currentPaymentMethod].submit;
}

function toggleUpsell(): void {
  const checkbox = document.getElementById("upsellCheckbox") as HTMLInputElement | null;
  const display = document.getElementById("modalTotalDisplay");
  const card = document.getElementById("upsellCard");

  isUpsellSelected = checkbox?.checked || false;

  if (card) card.classList.toggle("is-selected", isUpsellSelected);

  const total = BASE_PRICE + (isUpsellSelected ? UPSELL_PRICE : 0);
  if (display) display.textContent = formatBRL(total);

  updateInstallments(total);
}

// Valor de cada parcela: à vista em 1x, com juros (Tabela Price) a partir de 2x
function getInstallmentValue(total: number, n: number): number {
  if (n <= 1 || INSTALLMENT_RATE <= 0) return total / Math.max(n, 1);
  return (total * INSTALLMENT_RATE) / (1 - Math.pow(1 + INSTALLMENT_RATE, -n));
}

// Recalcula as opções de parcelamento mantendo a escolha atual
function updateInstallments(total: number): void {
  const select = document.getElementById("installmentsSelect") as HTMLSelectElement | null;
  if (!select) return;

  const previous = Number(select.value) || 1;
  select.innerHTML = "";

  for (let n = 1; n <= MAX_INSTALLMENTS; n++) {
    const option = document.createElement("option");
    option.value = String(n);
    option.textContent = n === 1
      ? `1x de ${formatBRL(total)} (à vista)`
      : `${n}x de ${formatBRL(getInstallmentValue(total, n))}`;
    select.appendChild(option);
  }

  select.value = String(Math.min(previous, MAX_INSTALLMENTS));
}

function getSelectedInstallments(): number {
  const select = document.getElementById("installmentsSelect") as HTMLSelectElement | null;
  return Number(select?.value) || 1;
}

// Recusou o Order Bump e ainda não viu o downsell: mostra o Pack Essencial
function handleCheckoutSubmit(event: Event): void {
  event.preventDefault();

  if (!isUpsellSelected && !hasSeenDownsell) {
    hasSeenDownsell = true;
    closeCheckoutModal();
    showModal("downsellModal");
    return;
  }

  processarPagamentoFinal();
}

// Recusa do downsell: segue com o pedido apenas do curso
function closeDownsellModal(): void {
  isDownsellAccepted = false;
  hideModal("downsellModal");
  processarPagamentoFinal();
}

function acceptDownsell(): void {
  isDownsellAccepted = true;
  hideModal("downsellModal");
  processarPagamentoFinal();
}

// Fechar no X / ESC / fundo: volta ao checkout sem perder os dados digitados
function dismissDownsell(): void {
  hideModal("downsellModal");
  showModal("checkoutModal");
}

function processarPagamentoFinal(): void {
  const submitBtn = document.getElementById("submitButton") as HTMLButtonElement | null;
  const total = BASE_PRICE
    + (isUpsellSelected ? UPSELL_PRICE : 0)
    + (isDownsellAccepted ? DOWNSELL_PRICE : 0);
  const installments = currentPaymentMethod === "card" ? getSelectedInstallments() : 1;
  const tipoPagamento = installments > 1
    ? `${PAYMENT_METHODS[currentPaymentMethod].label} em ${installments}x de ${formatBRL(getInstallmentValue(total, installments))}`
    : PAYMENT_METHODS[currentPaymentMethod].label;

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processando...';
  }

  setTimeout(() => {
    alert(`Pedido de ${formatBRL(total)} finalizado via ${tipoPagamento}! (Demonstração concluída - nenhum valor cobrado).`);

    if (submitBtn) submitBtn.disabled = false;
    (document.getElementById("checkoutForm") as HTMLFormElement | null)?.reset();
    switchPaymentMethod("card");
    toggleUpsell();
    closeCheckoutModal();
  }, 1200);
}

// Máscaras simples para os campos do cartão
function maskCardNumber(value: string): string {
  return value.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ");
}

function maskExpiry(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

document.addEventListener("DOMContentLoaded", () => {
  const elements = document.querySelectorAll(".reveal-up");

  if (!("IntersectionObserver" in window)) {
    elements.forEach(el => el.classList.add("active"));
  } else {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("active");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });

    elements.forEach(el => observer.observe(el));
  }

  // Fecha modais ao clicar no fundo escuro
  document.getElementById("checkoutModal")?.addEventListener("click", event => {
    if (event.target === event.currentTarget) closeCheckoutModal();
  });
  document.getElementById("downsellModal")?.addEventListener("click", event => {
    if (event.target === event.currentTarget) dismissDownsell();
  });

  // Fecha modais com a tecla ESC
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const downsell = document.getElementById("downsellModal");
    if (downsell && !downsell.classList.contains("hidden")) {
      dismissDownsell();
    } else {
      closeCheckoutModal();
    }
  });

  // Máscaras dos campos do cartão
  document.getElementById("cardNumber")?.addEventListener("input", event => {
    { const input = event.target as HTMLInputElement; input.value = maskCardNumber(input.value); };
  });
  document.getElementById("cardExpiry")?.addEventListener("input", event => {
    { const input = event.target as HTMLInputElement; input.value = maskExpiry(input.value); };
  });
  document.getElementById("cardCvv")?.addEventListener("input", event => {
    { const input = event.target as HTMLInputElement; input.value = input.value.replace(/\D/g, "").slice(0, 4); }
  });

  // Header ganha sombra/opacidade extra após rolar
  const header = document.getElementById("siteHeader");
  if (header) {
    const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  // Halo neon que acompanha o cursor nos cards de módulos
  document.querySelectorAll<HTMLElement>(".module-card").forEach(card => {
    card.addEventListener("pointermove", event => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      card.style.setProperty("--my", `${event.clientY - rect.top}px`);
    });
  });
});
