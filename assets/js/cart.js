/**
 * DAREMA TEA — Moteur de panier et de commande
 * Yamoussoukro, Côte d'Ivoire
 */

(function () {
  "use strict";

  // Constantes métier
  const WHATSAPP_NUMBER = "2250787501312";
  const SUPPLEMENT_PRICES = {
    chantilly: 500,
    tapioca: 500,
  };
  const SUPPLEMENT_LABELS = {
    chantilly: "Chantilly",
    tapioca: "Perles de tapioca",
  };
  const SUPPLEMENT_CARD_LABELS = {
    chantilly: "Chantilly",
    tapioca: "Extra tapioca",
  };
  const PRODUCT_IMAGES = {
    "roi-cacao": {
      withoutChantilly: "assets/img/drink-roi-cacao-without-chantilly.png",
      withChantilly: "assets/img/christmas/roi-du-cacao.png",
    },
    "milkshake-oreo": {
      withoutChantilly:
        "assets/img/drink-milkshake-oreo-wihtout-chantilly.png",
      withChantilly: "assets/img/christmas/milkshake-oreo.png",
    },
    "bubble-speculos": {
      withoutChantilly:
        "assets/img/drink-biscoff-tea-without-chantilly.png",
      withChantilly: "assets/img/drink-biscoff-tea.png",
    },
  };
  const ORDER_CUTOFF_MINUTES = 20 * 60;
  const DELIVERY_SLOTS = [
    { value: "15h00 – 16h00", endMinutes: 16 * 60 },
    { value: "16h00 – 17h00", endMinutes: 17 * 60 },
    { value: "17h00 – 18h00", endMinutes: 18 * 60 },
    { value: "18h00 – 19h00", endMinutes: 19 * 60 },
    { value: "19h00 – 20h00", endMinutes: 20 * 60 },
  ];
  const ORDER_TIME_ZONE = "Africa/Abidjan";
  const ORDER_TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
    timeZone: ORDER_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  // État du panier & commande
  const state = {
    items: [],
    supplements: {
      chantilly: 0,
      tapioca: 0,
    },
    customer: {
      fullName: "",
      phone: "",
      location: "",
      precision: "",
    },
    deliverySlot: DELIVERY_SLOTS[0].value,
    currentStep: 1, // 1: Panier, 2: Livraison, 3: Récapitulatif
  };

  // Stockage local
  const STORAGE_KEY = "darema_tea_order_v1";
  const LEGACY_CART_IMAGE_PATHS = {
    "donut-chocolat": "assets/img/christmas/cropped/donut-chocolat.png",
    "donut-speculos": "assets/img/christmas/cropped/donut-speculos.png",
    "donut-oreo": "assets/img/christmas/cropped/donut-oreo.png",
  };

  function saveState() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          items: state.items,
          supplements: state.supplements,
          customer: state.customer,
          deliverySlot: state.deliverySlot,
        }),
      );
    } catch (e) {
      console.warn("Impossible de sauvegarder le panier dans localStorage", e);
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (Array.isArray(data.items)) {
          state.items = data.items.map((item) => {
            const image = LEGACY_CART_IMAGE_PATHS[item.id];
            const normalizedItem = {
              ...item,
              img: image || item.img,
              supplements: normalizeSupplements(item.supplements),
            };
            normalizedItem.lineKey = getItemLineKey(normalizedItem);
            return normalizedItem;
          });
        }
        if (data.supplements) {
          state.supplements.chantilly = Number(data.supplements.chantilly) || 0;
          state.supplements.tapioca = Number(data.supplements.tapioca) || 0;
        }
        if (data.customer) {
          state.customer = { ...state.customer, ...data.customer };
        }
        if (data.deliverySlot) {
          state.deliverySlot = data.deliverySlot;
        }
      }
    } catch (e) {
      console.warn(
        "Erreur lors du chargement du panier depuis localStorage",
        e,
      );
    }
  }

  function getOrderDateParts(orderDate = new Date()) {
    const parts = Object.fromEntries(
      ORDER_TIME_FORMATTER.formatToParts(orderDate)
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, Number(part.value)]),
    );
    const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));

    return {
      ...parts,
      date,
      minuteOfDay: parts.hour * 60 + parts.minute,
    };
  }

  function getAvailableDeliverySlots(orderDate = new Date()) {
    const { minuteOfDay } = getOrderDateParts(orderDate);
    if (minuteOfDay >= ORDER_CUTOFF_MINUTES) return [];

    return DELIVERY_SLOTS.filter((slot) => slot.endMinutes > minuteOfDay);
  }

  function getOrdersClosedMessage() {
    return "Les créneaux de livraison du jour sont terminés. Revenez demain pour commander.";
  }

  function updateOrderAvailability() {
    const ordersClosed = getAvailableDeliverySlots().length === 0;
    const checkoutButton = document.getElementById("btn-to-step2");
    const closedNotice = document.getElementById("orders-closed-notice");

    document.querySelectorAll(".js-add-to-cart").forEach((button) => {
      button.disabled = ordersClosed;
    });
    document.querySelectorAll("[data-order-availability]").forEach((notice) => {
      notice.hidden = !ordersClosed;
      notice.textContent = ordersClosed ? getOrdersClosedMessage() : "";
    });
    if (checkoutButton) checkoutButton.disabled = ordersClosed;
    if (closedNotice) {
      closedNotice.hidden = !ordersClosed;
      closedNotice.textContent = getOrdersClosedMessage();
    }
  }

  function calculateDeliveryDate(orderDate = new Date()) {
    return getOrderDateParts(orderDate).date;
  }

  function formatDeliveryDate(date) {
    const formatted = date.toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: ORDER_TIME_ZONE,
    });
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  }

  // Exposer la fonction calculateDeliveryDate globalement pour conformité et tests
  window.calculateDeliveryDate = calculateDeliveryDate;
  window.formatDeliveryDate = formatDeliveryDate;

  /*===================================================================
      CALCULS FINANCIERS
    ===================================================================*/
  function calculateSubtotal(items) {
    return items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  }

  function calculateSupplementsTotal(supplements) {
    const chantilly =
      (supplements.chantilly || 0) * SUPPLEMENT_PRICES.chantilly;
    const tapioca = (supplements.tapioca || 0) * SUPPLEMENT_PRICES.tapioca;
    return chantilly + tapioca;
  }

  function getSupplementTotals(items, legacySupplements = {}) {
    const totals = {
      chantilly: Number(legacySupplements.chantilly) || 0,
      tapioca: Number(legacySupplements.tapioca) || 0,
    };

    items.forEach((item) => {
      const itemSupplements = normalizeSupplements(item.supplements);
      totals.chantilly += itemSupplements.chantilly * item.quantity;
      totals.tapioca += itemSupplements.tapioca * item.quantity;
    });

    return totals;
  }

  function normalizeSupplements(supplements = {}) {
    return {
      chantilly: Math.max(0, Number(supplements.chantilly) || 0),
      tapioca: Math.max(0, Number(supplements.tapioca) || 0),
    };
  }

  function getProductImage(productId, supplements, fallbackImage) {
    const imageSet = PRODUCT_IMAGES[productId];
    if (!imageSet) return fallbackImage;
    const normalizedSupplements = normalizeSupplements(supplements);
    return normalizedSupplements.chantilly > 0
      ? imageSet.withChantilly
      : imageSet.withoutChantilly;
  }

  function updateImageSource(imageElement, nextSource) {
    if (!imageElement || !nextSource || imageElement.src.endsWith(nextSource)) {
      return;
    }
    imageElement.style.opacity = "0";
    imageElement.style.transform = "scale(0.97)";
    window.setTimeout(() => {
      imageElement.src = nextSource;
      const revealImage = () => {
        imageElement.style.opacity = "1";
        imageElement.style.transform = "scale(1)";
      };
      if (imageElement.complete) {
        revealImage();
      } else {
        imageElement.onload = revealImage;
      }
    }, 120);
  }

  function getItemLineKey(item) {
    const supplements = normalizeSupplements(item.supplements);
    return `${item.id}|c${supplements.chantilly}|t${supplements.tapioca}`;
  }

  function getItemSupplementText(item) {
    const supplements = normalizeSupplements(item.supplements);
    return Object.keys(SUPPLEMENT_LABELS)
      .filter((type) => supplements[type] > 0)
      .map((type) => `${SUPPLEMENT_LABELS[type]} × ${supplements[type]}`)
      .join(" + ");
  }

  function getItemSupplementDetails(item) {
    const supplements = normalizeSupplements(item.supplements);
    return Object.keys(SUPPLEMENT_LABELS)
      .filter((type) => supplements[type] > 0)
      .map((type) => ({
        label: SUPPLEMENT_LABELS[type],
        quantity: supplements[type],
        amountPerDrink: supplements[type] * SUPPLEMENT_PRICES[type],
      }));
  }

  function getAvailableSupplementTypes(item) {
    const addButton = Array.from(
      document.querySelectorAll(".js-add-to-cart"),
    ).find((button) => button.dataset.id === item.id);
    const availableTypes = (addButton?.dataset.supplements || "")
      .split(/\s+/)
      .filter((type) => Object.keys(SUPPLEMENT_LABELS).includes(type));
    const selectedTypes = Object.keys(SUPPLEMENT_LABELS).filter(
      (type) => normalizeSupplements(item.supplements)[type] > 0,
    );

    return [...new Set([...availableTypes, ...selectedTypes])];
  }

  function calculateTotal(items, supplements, deliveryFee = 0) {
    return (
      calculateSubtotal(items) +
      calculateSupplementsTotal(getSupplementTotals(items, supplements)) +
      deliveryFee
    );
  }

  function getTotalItemCount() {
    return state.items.reduce((acc, item) => acc + item.quantity, 0);
  }

  function formatMoney(amount) {
    return amount.toLocaleString("fr-FR") + " FCFA";
  }

  /*===================================================================
      7. GÉNÉRATION DU MESSAGE WHATSAPP
    ===================================================================*/
  function generateWhatsAppMessage(order) {
    let msg = "*NOUVELLE COMMANDE — DAREMA TEA*\n\n";

    msg += "*CLIENT*\n";
    msg += `Nom : ${order.customer.fullName.trim()}\n`;
    msg += `Téléphone : ${order.customer.phone.trim()}\n\n`;

    msg += "*COMMANDE*\n";
    order.items.forEach((item) => {
      const itemSubtotal = (item.price * item.quantity).toLocaleString("fr-FR");
      const itemSupplements = getItemSupplementText(item);
      const supplementText = itemSupplements
        ? ` (${itemSupplements} par boisson)`
        : "";
      msg += `- ${item.name} × ${item.quantity}${supplementText} — ${itemSubtotal} FCFA\n`;
    });

    const supplementTotals = getSupplementTotals(
      order.items,
      order.supplements,
    );
    const hasTapioca = supplementTotals.tapioca > 0;
    const hasChantilly = supplementTotals.chantilly > 0;

    if (hasTapioca || hasChantilly) {
      msg += "\n*SUPPLÉMENTS*\n";
      if (hasTapioca) {
        const tapTotal = (
          supplementTotals.tapioca * SUPPLEMENT_PRICES.tapioca
        ).toLocaleString("fr-FR");
        msg += `- Perles de tapioca × ${supplementTotals.tapioca} — ${tapTotal} FCFA\n`;
      }
      if (hasChantilly) {
        const chanTotal = (
          supplementTotals.chantilly * SUPPLEMENT_PRICES.chantilly
        ).toLocaleString("fr-FR");
        msg += `- Chantilly × ${supplementTotals.chantilly} — ${chanTotal} FCFA\n`;
      }
    }

    msg += `\n*TOTAL : ${order.total.toLocaleString("fr-FR")} FCFA*\n\n`;

    msg += "*LIVRAISON*\n";
    msg += `Date : ${order.deliveryDate}\n`;
    msg += `Heure : ${order.deliverySlot}\n`;
    const loc =
      order.customer.precision && order.customer.precision.trim().length > 0
        ? `${order.customer.location.trim()} (${order.customer.precision.trim()})`
        : order.customer.location.trim();
    msg += `Lieu : Yamoussoukro — ${loc}`;

    return msg;
  }

  /*===================================================================
      ACTIONS SUR LE PANIER
    ===================================================================*/
  function addItem(product) {
    if (getAvailableDeliverySlots().length === 0) {
      updateOrderAvailability();
      showToast(getOrdersClosedMessage());
      return;
    }

    const supplements = normalizeSupplements(product.supplements);
    const lineKey = getItemLineKey({ id: product.id, supplements });
    const existingIndex = state.items.findIndex(
      (item) => getItemLineKey(item) === lineKey,
    );
    if (existingIndex > -1) {
      state.items[existingIndex].quantity += 1;
    } else {
      state.items.push({
        id: product.id,
        name: product.name,
        price: Number(product.price) || 0,
        img: getProductImage(
          product.id,
          supplements,
          product.img || "assets/img/drink-boba-tea.png",
        ),
        quantity: 1,
        category: product.category || "Bubble Tea",
        supplements,
        lineKey,
      });
    }
    saveState();
    updateUI();
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate([60, 30, 60]);
    }
    showToast(`✓ ${product.name} ajouté au panier !`);
    triggerBadgeAnimation();
  }

  function updateItemQty(lineKey, delta) {
    const item = state.items.find((i) => getItemLineKey(i) === lineKey);
    if (!item) return;

    item.quantity += delta;
    if (item.quantity <= 0) {
      removeItem(lineKey);
      return;
    }
    saveState();
    updateUI();
  }

  function applyItemSupplements(lineKey, quantity, supplements) {
    const sourceIndex = state.items.findIndex(
      (item) => getItemLineKey(item) === lineKey,
    );
    const sourceItem = state.items[sourceIndex];
    if (!sourceItem) return;

    const quantityToMove = Number(quantity);
    if (
      !Number.isInteger(quantityToMove) ||
      quantityToMove < 1 ||
      quantityToMove > sourceItem.quantity
    ) {
      showToast(
        `Choisissez un nombre de boissons compris entre 1 et ${sourceItem.quantity}.`,
      );
      return;
    }

    const nextSupplements = normalizeSupplements(supplements);
    const nextLineKey = getItemLineKey({
      id: sourceItem.id,
      supplements: nextSupplements,
    });
    if (nextLineKey === lineKey) {
      showToast("Ces suppléments sont déjà appliqués à cette quantité.");
      return;
    }

    const matchingItem = state.items.find(
      (item) => getItemLineKey(item) === nextLineKey,
    );
    sourceItem.quantity -= quantityToMove;
    if (sourceItem.quantity === 0) state.items.splice(sourceIndex, 1);

    if (matchingItem) {
      matchingItem.quantity += quantityToMove;
      matchingItem.img = getProductImage(
        matchingItem.id,
        nextSupplements,
        matchingItem.img,
      );
    } else {
      const nextItem = {
        ...sourceItem,
        quantity: quantityToMove,
        supplements: nextSupplements,
        lineKey: nextLineKey,
        img: getProductImage(
          sourceItem.id,
          nextSupplements,
          sourceItem.img,
        ),
      };
      state.items.push(nextItem);
    }

    saveState();
    updateUI();
    const drinkLabel = quantityToMove > 1 ? "boissons" : "boisson";
    showToast(`Suppléments mis à jour pour ${quantityToMove} ${drinkLabel}.`);
  }

  function removeItem(lineKey) {
    state.items = state.items.filter((i) => getItemLineKey(i) !== lineKey);
    saveState();
    updateUI();
  }

  function removeOneProduct(productId) {
    const item = [...state.items].reverse().find((i) => i.id === productId);
    if (item) updateItemQty(getItemLineKey(item), -1);
  }

  function toggleSupplement(type, isChecked) {
    if (isChecked) {
      if (state.supplements[type] === 0) state.supplements[type] = 1;
    } else {
      state.supplements[type] = 0;
    }
    saveState();
    updateUI();
  }

  function changeSupplementQty(type, delta) {
    const current = state.supplements[type] || 0;
    const next = Math.max(0, current + delta);
    state.supplements[type] = next;
    saveState();
    updateUI();
  }

  /*===================================================================
      GESTION DU DRAWER & DES ÉTAPES
    ===================================================================*/
  function openDrawer(step = state.currentStep) {
    goToStep(step);
    const drawer = document.getElementById("cart-drawer");
    const overlay = document.getElementById("cart-overlay");
    if (drawer && overlay) {
      drawer.classList.add("active");
      overlay.classList.add("active");
      document.body.style.overflow = "hidden"; // Empêcher le scroll sous le drawer
    }
  }

  function closeDrawer() {
    const drawer = document.getElementById("cart-drawer");
    const overlay = document.getElementById("cart-overlay");
    if (drawer && overlay) {
      drawer.classList.remove("active");
      overlay.classList.remove("active");
      document.body.style.overflow = "";
    }
  }

  function goToStep(step) {
    state.currentStep = step;

    // Mise à jour de la barre de progression
    const step1 = document.getElementById("step-indicator-1");
    const step2 = document.getElementById("step-indicator-2");
    const step3 = document.getElementById("step-indicator-3");
    const progressBar = document.getElementById("steps-progress-bar");

    [step1, step2, step3].forEach(
      (el) => el && el.classList.remove("active", "completed"),
    );

    if (step === 1) {
      if (step1) step1.classList.add("active");
      if (progressBar) progressBar.style.width = "0%";
    } else if (step === 2) {
      if (step1) step1.classList.add("completed");
      if (step2) step2.classList.add("active");
      if (progressBar) progressBar.style.width = "45%";
    } else if (step === 3) {
      if (step1) step1.classList.add("completed");
      if (step2) step2.classList.add("completed");
      if (step3) step3.classList.add("active");
      if (progressBar) progressBar.style.width = "90%";
    }

    // Affichage des vues
    const view1 = document.getElementById("cart-view-1");
    const view2 = document.getElementById("cart-view-2");
    const view3 = document.getElementById("cart-view-3");

    if (view1) view1.classList.toggle("active", step === 1);
    if (view2) view2.classList.toggle("active", step === 2);
    if (view3) view3.classList.toggle("active", step === 3);

    const footer1 = document.getElementById("cart-step1-footer");
    const footer2 = document.getElementById("cart-step2-footer");
    const footer3 = document.getElementById("cart-step3-footer");
    if (footer1) footer1.style.display = step === 1 ? "block" : "none";
    if (footer2) footer2.style.display = step === 2 ? "block" : "none";
    if (footer3) footer3.style.display = step === 3 ? "block" : "none";

    // Scroll en haut du drawer
    const body = document.querySelector(".cart-body");
    if (body) body.scrollTop = 0;

    renderCurrentStep();
  }

  /*===================================================================
      RENDU INTERFACE (UI)
    ===================================================================*/
  function updateUI() {
    updateBadges();
    renderCurrentStep();
    updateProductQuantities();
  }

  function updateProductQuantities() {
    document.querySelectorAll(".product-card__quantity").forEach((control) => {
      const productId = control.dataset.productId;
      const quantity = state.items
        .filter((item) => item.id === productId)
        .reduce((total, item) => total + item.quantity, 0);
      const quantityLabel = control.querySelector(
        ".product-card__quantity-value",
      );
      const minusButton = control.querySelector(".js-product-minus");

      if (quantityLabel) quantityLabel.textContent = quantity;
      if (minusButton) minusButton.disabled = quantity === 0;
      control.classList.toggle("has-items", quantity > 0);
    });
  }

  function updateBadges() {
    const count = getTotalItemCount();
    const total = calculateTotal(state.items, state.supplements);

    // Header badge
    const navBadge = document.getElementById("nav-cart-badge");
    if (navBadge) {
      navBadge.textContent = count;
      navBadge.style.display = count > 0 ? "inline-flex" : "none";
    }

    // Header count dans le drawer
    const headerCount = document.getElementById("cart-header-count");
    if (headerCount) {
      headerCount.textContent =
        count > 0 ? `(${count} article${count > 1 ? "s" : ""})` : "";
    }
  }

  function triggerBadgeAnimation() {
    const badges = document.querySelectorAll(".nav__cart-badge");
    badges.forEach((b) => {
      b.classList.remove("cart-badge-bounce");
      void b.offsetWidth; // trigger reflow
      b.classList.add("cart-badge-bounce");
    });
  }

  function renderCurrentStep() {
    if (state.currentStep === 1) renderStep1();
    if (state.currentStep === 2) renderStep2();
    if (state.currentStep === 3) renderStep3();
  }

  /* Étape 1 : Panier */
  function renderStep1() {
    const listEl = document.getElementById("cart-items-list");
    const emptyEl = document.getElementById("cart-empty-state");
    const footerEl = document.getElementById("cart-step1-footer");
    const supplementsEl = document.getElementById("cart-supplements-section");
    const availableSlots = getAvailableDeliverySlots();
    const orderButton = document.getElementById("btn-to-step2");
    const closedNotice = document.getElementById("orders-closed-notice");

    if (orderButton) orderButton.disabled = availableSlots.length === 0;
    if (closedNotice) {
      closedNotice.hidden = availableSlots.length > 0;
      closedNotice.textContent = getOrdersClosedMessage();
    }

    const subtotal = calculateSubtotal(state.items);
    const supplementTotals = getSupplementTotals(
      state.items,
      state.supplements,
    );
    const suppTotal = calculateSupplementsTotal(supplementTotals);
    const total = calculateTotal(state.items, state.supplements);
    const supplementBreakdownEl = document.getElementById(
      "cart-supplement-breakdown",
    );

    if (supplementBreakdownEl) {
      supplementBreakdownEl.innerHTML = Object.keys(SUPPLEMENT_LABELS)
        .filter((type) => supplementTotals[type] > 0)
        .map(
          (type) => `
            <div class="cart-breakdown__supplement-row">
              <span>${SUPPLEMENT_LABELS[type]} × ${supplementTotals[type]}</span>
              <span>${formatMoney(supplementTotals[type] * SUPPLEMENT_PRICES[type])}</span>
            </div>
          `,
        )
        .join("");
      supplementBreakdownEl.hidden = supplementBreakdownEl.childElementCount === 0;
    }

    if (state.items.length === 0) {
      if (listEl) listEl.style.display = "none";
      if (supplementsEl) supplementsEl.style.display = "none";
      if (emptyEl) emptyEl.style.display = "block";
      if (footerEl) footerEl.style.display = "none";
      return;
    }

    if (emptyEl) emptyEl.style.display = "none";
    if (listEl) listEl.style.display = "flex";
    if (supplementsEl) {
      supplementsEl.style.display =
        state.supplements.chantilly > 0 || state.supplements.tapioca > 0
          ? "block"
          : "none";
    }
    if (footerEl) footerEl.style.display = "block";

    // Rendu des articles
    if (listEl) {
      listEl.innerHTML = state.items
        .map(
          (item) => {
            const itemSupplements = getItemSupplementDetails(item);
            const availableSupplementTypes = getAvailableSupplementTypes(item);
            const selectedSupplements = normalizeSupplements(item.supplements);
            const unitPriceWithSupplements =
              item.price + calculateSupplementsTotal(item.supplements);
            return `
                <div class="cart-item" data-id="${item.id}">
                    <div class="cart-item__img-box">
                        <img src="${item.img}" alt="${item.name}" class="cart-item__img">
                    </div>
                    <div class="cart-item__details">
                        <h4 class="cart-item__name">${item.name}</h4>
                        <span class="cart-item__unit-price">${formatMoney(unitPriceWithSupplements)} l'unité</span>
                        <div class="cart-item__addons">
                            <span class="cart-item__addons-title">Suppléments</span>
                            ${itemSupplements.length
                              ? itemSupplements.map((supplement) => `
                                  <span class="cart-item__addon-row">
                                      <span>${supplement.label} × ${supplement.quantity}</span>
                                      <strong>+${formatMoney(supplement.amountPerDrink)} / boisson</strong>
                                  </span>
                              `).join("")
                              : '<span class="cart-item__addons-empty">Aucun supplément</span>'}
                        </div>
                        <div class="cart-item__stepper">
                            <button type="button" class="cart-stepper__btn js-qty-minus" data-line-key="${getItemLineKey(item)}" aria-label="Diminuer ${item.name}">−</button>
                            <span class="cart-stepper__qty">${item.quantity}</span>
                            <button type="button" class="cart-stepper__btn js-qty-plus" data-line-key="${getItemLineKey(item)}" aria-label="Augmenter ${item.name}">+</button>
                        </div>
                        ${availableSupplementTypes.length
                          ? `<button type="button" class="cart-item__edit-addons js-edit-item-supplements" data-line-key="${getItemLineKey(item)}" aria-expanded="false">Ajuster les suppléments</button>`
                          : ""}
                    </div>
                    <div class="cart-item__right">
                        <span class="cart-item__subtotal">${formatMoney((item.price + calculateSupplementsTotal(item.supplements)) * item.quantity)}</span>
                        <button type="button" class="cart-item__remove js-remove-item" data-line-key="${getItemLineKey(item)}" title="Supprimer ${item.name}" aria-label="Supprimer ${item.name}">
                            <i class="ri-delete-bin-line"></i>
                        </button>
                    </div>
                    ${availableSupplementTypes.length
                      ? `
                        <div class="cart-item__customizer" hidden>
                            <p class="cart-item__customizer-help">Choisissez les suppléments et le nombre de boissons à modifier. Le reste restera inchangé.</p>
                            <div class="cart-item__customizer-options">
                                ${availableSupplementTypes.map((type) => `
                                    <label class="cart-item__customizer-option">
                                        <input type="checkbox" data-cart-supplement="${type}" aria-label="${SUPPLEMENT_LABELS[type]} pour ${item.name}" ${selectedSupplements[type] > 0 ? "checked" : ""}>
                                        <span>${SUPPLEMENT_LABELS[type]}</span>
                                        <strong>+${formatMoney(SUPPLEMENT_PRICES[type])}</strong>
                                    </label>
                                `).join("")}
                            </div>
                            <div class="cart-item__customizer-actions">
                                <label class="cart-item__customizer-quantity">
                                    <span>Quantité à modifier</span>
                                    <input type="number" class="js-supplement-apply-quantity" min="1" max="${item.quantity}" value="1" aria-label="Nombre de boissons à modifier pour ${item.name}">
                                </label>
                                <button type="button" class="cart-item__apply-addons js-apply-item-supplements" data-line-key="${getItemLineKey(item)}">Appliquer</button>
                            </div>
                        </div>
                      `
                      : ""}
                </div>
            `;
          },
        )
        .join("");
    }

    // Rendu des suppléments
    const chantillyCheckbox = document.getElementById("supp-chantilly-check");
    const tapiocaCheckbox = document.getElementById("supp-tapioca-check");
    const chantillyQty = document.getElementById("supp-chantilly-qty");
    const tapiocaQty = document.getElementById("supp-tapioca-qty");

    if (chantillyCheckbox)
      chantillyCheckbox.checked = (state.supplements.chantilly || 0) > 0;
    if (tapiocaCheckbox)
      tapiocaCheckbox.checked = (state.supplements.tapioca || 0) > 0;
    if (chantillyQty)
      chantillyQty.textContent = state.supplements.chantilly || 0;
    if (tapiocaQty) tapiocaQty.textContent = state.supplements.tapioca || 0;

    // Breakdown step 1
    const subtotalEl = document.getElementById("cart-subtotal-val");
    const suppValEl = document.getElementById("cart-supplements-val");
    const totalEl = document.getElementById("cart-total-val");

    if (subtotalEl) subtotalEl.textContent = formatMoney(subtotal);
    if (suppValEl)
      suppValEl.textContent =
        suppTotal > 0 ? `+ ${formatMoney(suppTotal)}` : "0 FCFA";
    if (totalEl) totalEl.textContent = formatMoney(total);
  }

  /* Étape 2 : Livraison et créneau */
  function renderStep2() {
    const nextDeliveryDate = calculateDeliveryDate();
    const formattedDate = formatDeliveryDate(nextDeliveryDate);
    const availableSlots = getAvailableDeliverySlots();
    const availableSlotValues = new Set(
      availableSlots.map((slot) => slot.value),
    );

    // Date calculée
    const dateEl = document.getElementById("delivery-date-display");
    if (dateEl) {
      dateEl.textContent = formattedDate;
    }

    // Pré-remplissage des inputs formulaire
    const inputName = document.getElementById("delivery-name");
    const inputPhone = document.getElementById("delivery-phone");
    const inputLocation = document.getElementById("delivery-location");
    const inputPrecision = document.getElementById("delivery-precision");

    if (inputName && !inputName.value)
      inputName.value = state.customer.fullName;
    if (inputPhone && !inputPhone.value)
      inputPhone.value = state.customer.phone;
    if (inputLocation && !inputLocation.value)
      inputLocation.value = state.customer.location;
    if (inputPrecision && !inputPrecision.value)
      inputPrecision.value = state.customer.precision;

    if (!availableSlotValues.has(state.deliverySlot)) {
      state.deliverySlot = availableSlots[0]?.value || "";
    }

    // Créneaux encore disponibles aujourd'hui
    const slotRadios = document.querySelectorAll('input[name="delivery-slot"]');
    slotRadios.forEach((radio) => {
      const slotContainer = radio.closest(".delivery-slot-item");
      const isAvailable = availableSlotValues.has(radio.value);
      radio.disabled = !isAvailable;
      if (slotContainer) slotContainer.hidden = !isAvailable;
      radio.checked = radio.value === state.deliverySlot;
    });

    const closedNotice = document.getElementById("delivery-closed-notice");
    if (closedNotice) {
      closedNotice.hidden = availableSlots.length > 0;
      closedNotice.textContent = getOrdersClosedMessage();
    }

    const continueButton = document.getElementById("btn-to-step3");
    if (continueButton) continueButton.disabled = availableSlots.length === 0;

    // Total dans le bouton step 2
    const total = calculateTotal(state.items, state.supplements);
    const btnTotal = document.getElementById("step2-btn-total");
    if (btnTotal) btnTotal.textContent = `(${formatMoney(total)})`;
  }

  /* Étape 3 : Récapitulatif Final & WhatsApp */
  function renderStep3() {
    const nextDeliveryDate = calculateDeliveryDate();
    const formattedDate = formatDeliveryDate(nextDeliveryDate);
    const total = calculateTotal(state.items, state.supplements);

    // Liste des articles récap
    const recapItemsEl = document.getElementById("recap-items-container");
    if (recapItemsEl) {
      let html = state.items
        .map(
          (item) => `
                <div class="recap-item-row">
                    <span class="recap-item-row__name">${item.name} × ${item.quantity}${getItemSupplementText(item) ? ` (${getItemSupplementText(item)} par boisson)` : ""}</span>
                    <span class="recap-item-row__dots"></span>
                    <span class="recap-item-row__price">${formatMoney((item.price + calculateSupplementsTotal(item.supplements)) * item.quantity)}</span>
                </div>
            `,
        )
        .join("");

      const supplementTotals = getSupplementTotals(
        state.items,
        state.supplements,
      );
      if (supplementTotals.tapioca > 0) {
        html += `
                    <div class="recap-item-row">
                        <span class="recap-item-row__name">Perles de tapioca × ${supplementTotals.tapioca}</span>
                        <span class="recap-item-row__dots"></span>
                        <span class="recap-item-row__price">Inclus dans les boissons</span>
                    </div>
                `;
      }
      if (supplementTotals.chantilly > 0) {
        html += `
                    <div class="recap-item-row">
                        <span class="recap-item-row__name">Chantilly × ${supplementTotals.chantilly}</span>
                        <span class="recap-item-row__dots"></span>
                        <span class="recap-item-row__price">Inclus dans les boissons</span>
                    </div>
                `;
      }

      recapItemsEl.innerHTML = html;
    }

    // Total récapitulatif
    const recapTotalEl = document.getElementById("recap-total-val");
    if (recapTotalEl) recapTotalEl.textContent = formatMoney(total);

    // Infos livraison récap
    const recapDateEl = document.getElementById("recap-delivery-date");
    const recapSlotEl = document.getElementById("recap-delivery-slot");
    const recapLocEl = document.getElementById("recap-delivery-location");
    const recapClientEl = document.getElementById("recap-client-info");

    if (recapDateEl) recapDateEl.textContent = formattedDate;
    if (recapSlotEl) recapSlotEl.textContent = state.deliverySlot;

    if (recapLocEl) {
      const prec =
        state.customer.precision && state.customer.precision.trim()
          ? ` (${state.customer.precision.trim()})`
          : "";
      recapLocEl.textContent = `Yamoussoukro — ${state.customer.location.trim()}${prec}`;
    }

    if (recapClientEl) {
      recapClientEl.textContent = `${state.customer.fullName.trim()} • ${state.customer.phone.trim()}`;
    }
  }

  /*===================================================================
      VALIDATION DU FORMULAIRE DE LIVRAISON (STEP 2 -> STEP 3)
    ===================================================================*/
  function validateAndProceedToStep3() {
      const availableSlots = getAvailableDeliverySlots();
      if (availableSlots.length === 0) {
        goToStep(1);
        showToast(getOrdersClosedMessage());
        return;
      }

      const selectedSlot = document.querySelector(
        'input[name="delivery-slot"]:checked',
      );
      if (
        !selectedSlot ||
        !availableSlots.some((slot) => slot.value === selectedSlot.value)
      ) {
        renderStep2();
        showToast("Ce créneau vient de se terminer. Choisissez un créneau encore disponible.");
        return;
      }

    const inputName = document.getElementById("delivery-name");
    const inputPhone = document.getElementById("delivery-phone");
    const inputLocation = document.getElementById("delivery-location");
    const inputPrecision = document.getElementById("delivery-precision");

    const nameError = document.getElementById("name-error");
    const phoneError = document.getElementById("phone-error");
    const locationError = document.getElementById("location-error");

    let isValid = true;

    // Nom
    const nameVal = inputName ? inputName.value.trim() : "";
    if (!nameVal) {
      if (nameError) nameError.classList.add("visible");
      if (inputName) inputName.focus();
      isValid = false;
    } else {
      if (nameError) nameError.classList.remove("visible");
    }

    // Téléphone
    const phoneVal = inputPhone ? inputPhone.value.trim() : "";
    if (!phoneVal || phoneVal.length < 8) {
      if (phoneError) phoneError.classList.add("visible");
      if (isValid && inputPhone) inputPhone.focus();
      isValid = false;
    } else {
      if (phoneError) phoneError.classList.remove("visible");
    }

    // Lieu
    const locationVal = inputLocation ? inputLocation.value.trim() : "";
    if (!locationVal) {
      if (locationError) locationError.classList.add("visible");
      if (isValid && inputLocation) inputLocation.focus();
      isValid = false;
    } else {
      if (locationError) locationError.classList.remove("visible");
    }

    if (!isValid) return;

    // Enregistrer dans le state
    state.customer.fullName = nameVal;
    state.customer.phone = phoneVal;
    state.customer.location = locationVal;
    state.customer.precision = inputPrecision
      ? inputPrecision.value.trim()
      : "";

    // Récupérer le créneau
    state.deliverySlot = selectedSlot.value;

    saveState();
    goToStep(3);
  }

  /*===================================================================
      FINALISATION ET ENVOI WHATSAPP
    ===================================================================*/
  function finalizeWhatsAppOrder() {
      const availableSlots = getAvailableDeliverySlots();
      if (availableSlots.length === 0) {
        goToStep(1);
        showToast(getOrdersClosedMessage());
        return;
      }
      if (!availableSlots.some((slot) => slot.value === state.deliverySlot)) {
        goToStep(2);
        showToast("Ce créneau vient de se terminer. Choisissez un créneau encore disponible.");
        return;
      }

    const nextDeliveryDate = calculateDeliveryDate();
    const formattedDate = formatDeliveryDate(nextDeliveryDate);
    const total = calculateTotal(state.items, state.supplements);

    const orderData = {
      customer: state.customer,
      items: state.items,
      supplements: state.supplements,
      deliveryDate: formattedDate,
      deliverySlot: state.deliverySlot,
      total: total,
    };

    const message = generateWhatsAppMessage(orderData);
    const encoded = encodeURIComponent(message);
    const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encoded}`;

    // Ouvrir WhatsApp
    window.open(url, "_blank");

    // Notification de confirmation
    showToast("Commande transmise à WhatsApp ! Merci pour votre confiance ♡");
  }

  /*===================================================================
      TOAST NOTIFICATION
    ===================================================================*/
  let toastTimeout = null;
  function showToast(message) {
    let toast = document.getElementById("cart-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "cart-toast";
      toast.className = "cart-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      toast.innerHTML = `
                <i class="ri-checkbox-circle-fill cart-toast__icon"></i>
                <span id="cart-toast-msg"></span>
                <span class="cart-toast__action" id="cart-toast-action">Voir</span>
            `;
      document.body.appendChild(toast);

      toast
        .querySelector("#cart-toast-action")
        .addEventListener("click", () => {
          openDrawer(1);
        });
    }

    const msgEl = document.getElementById("cart-toast-msg");
    if (msgEl) msgEl.textContent = message;

    toast.classList.add("active");

    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toast.classList.remove("active");
    }, 3200);
  }

  /*===================================================================
      INJECTION DU HTML DU DRAWER ET DU PANIER
    ===================================================================*/
  function injectCartElements() {
    // Bouton Panier dans le Header
    const navButtons = document.querySelector(".nav__buttons");
    if (navButtons && !document.getElementById("nav-cart-btn")) {
      const navCartBtn = document.createElement("button");
      navCartBtn.type = "button";
      navCartBtn.id = "nav-cart-btn";
      navCartBtn.className = "nav__cart-btn";
      navCartBtn.setAttribute("aria-label", "Voir le panier");
      navCartBtn.innerHTML = `
                <i class="ri-shopping-bag-3-line"></i>
                <span class="nav__cart-badge" id="nav-cart-badge" style="display:none;">0</span>
            `;
      navButtons.insertBefore(navCartBtn, navButtons.firstChild);
    }

    // 3. Overlay & Drawer
    if (!document.getElementById("cart-drawer")) {
      const drawerContainer = document.createElement("div");
      drawerContainer.innerHTML = `
                <div class="cart-overlay" id="cart-overlay"></div>
                <aside class="cart-drawer" id="cart-drawer" role="dialog" aria-modal="true" aria-label="Panier de commande">
                    <!-- Drawer Header -->
                    <div class="cart-header">
                        <div class="cart-header__top">
                            <div class="cart-header__title-group">
                                <i class="ri-drinks-2-fill cart-header__icon"></i>
                                <h3 class="cart-header__title">Commande DAREMA</h3>
                                <span class="cart-header__count" id="cart-header-count"></span>
                            </div>
                            <button type="button" class="cart-header__close" id="cart-close-btn" aria-label="Fermer le panier">
                                <i class="ri-close-large-line"></i>
                            </button>
                        </div>

                        <!-- Stepper -->
                        <div class="cart-steps">
                            <div class="cart-steps__bar" id="steps-progress-bar"></div>
                            
                            <button type="button" class="cart-step active" id="step-indicator-1" data-step="1">
                                <span class="cart-step__circle">1</span>
                                <span class="cart-step__label">Panier</span>
                            </button>

                            <button type="button" class="cart-step" id="step-indicator-2" data-step="2">
                                <span class="cart-step__circle">2</span>
                                <span class="cart-step__label">Livraison</span>
                            </button>

                            <button type="button" class="cart-step" id="step-indicator-3" data-step="3">
                                <span class="cart-step__circle">3</span>
                                <span class="cart-step__label">Validation</span>
                            </button>
                        </div>
                    </div>

                    <!-- Drawer Body -->
                    <div class="cart-body">
                        <!-- ================= ÉTAPE 1 : PANIER ================= -->
                        <div class="cart-view active" id="cart-view-1">
                            <!-- Empty State -->
                            <div class="cart-empty" id="cart-empty-state" style="display:none;">
                                <div class="cart-empty__icon">
                                    <i class="ri-cup-line"></i>
                                </div>
                                <h4 class="cart-empty__title">Votre panier est vide</h4>
                                <p class="cart-empty__text">Laissez-vous tenter par nos donuts et boissons gourmandes à Yamoussoukro !</p>
                                <button type="button" class="cart-empty__btn" id="cart-browse-menu-btn">
                                    <i class="ri-restaurant-line"></i> Découvrir la carte
                                </button>
                            </div>

                            <!-- Cart Items List -->
                            <div class="cart-items" id="cart-items-list"></div>

                            <!-- Personnalisation / Suppléments -->
                            <div class="cart-supplements" id="cart-supplements-section">
                                <div class="cart-supplements__header">
                                    <h4 class="cart-supplements__title">
                                        <i class="ri-sparkling-fill"></i> Personnalisez votre commande
                                    </h4>
                                    <p class="cart-supplements__subtitle">Ajoutez des toppings gourmands à votre commande :</p>
                                </div>

                                <div class="cart-supplements__list">
                                    <!-- Chantilly -->
                                    <div class="cart-supplement-card" id="supp-card-chantilly">
                                        <div class="cart-supplement-card__left">
                                            <input type="checkbox" id="supp-chantilly-check" class="cart-supplement-card__checkbox">
                                            <div class="cart-supplement-card__info">
                                                <span class="cart-supplement-card__name">Chantilly</span>
                                                <span class="cart-supplement-card__price">+500 FCFA</span>
                                            </div>
                                        </div>
                                        <div class="cart-supplement-card__stepper">
                                            <button type="button" class="cart-stepper__btn js-supp-minus" data-type="chantilly">−</button>
                                            <span class="cart-stepper__qty" id="supp-chantilly-qty">0</span>
                                            <button type="button" class="cart-stepper__btn js-supp-plus" data-type="chantilly">+</button>
                                        </div>
                                    </div>

                                    <!-- Tapioca -->
                                    <div class="cart-supplement-card" id="supp-card-tapioca">
                                        <div class="cart-supplement-card__left">
                                            <input type="checkbox" id="supp-tapioca-check" class="cart-supplement-card__checkbox">
                                            <div class="cart-supplement-card__info">
                                                <span class="cart-supplement-card__name">Extra Perles de tapioca</span>
                                                <span class="cart-supplement-card__price">+500 FCFA</span>
                                            </div>
                                        </div>
                                        <div class="cart-supplement-card__stepper">
                                            <button type="button" class="cart-stepper__btn js-supp-minus" data-type="tapioca">−</button>
                                            <span class="cart-stepper__qty" id="supp-tapioca-qty">0</span>
                                            <button type="button" class="cart-stepper__btn js-supp-plus" data-type="tapioca">+</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- ================= ÉTAPE 2 : LIVRAISON & CRÉNEAU ================= -->
                        <div class="cart-view" id="cart-view-2">
                            <p class="order-closed-notice" id="delivery-closed-notice" role="status" hidden></p>
                            <!-- Calculated delivery date -->
                            <div class="delivery-date-card">
                                <span class="delivery-date-card__sub">
                                    <i class="ri-calendar-check-line"></i>
                                    <span>Livraison prévue</span>
                                </span>
                                <h3 class="delivery-date-card__main" id="delivery-date-display">...</h3>
                                <span class="delivery-date-card__badge">Préparation fraîche garantie</span>
                            </div>

                            <!-- Slots -->
                            <h4 class="delivery-section-title">
                                <i class="ri-time-fill"></i> Choisissez votre créneau :
                            </h4>
                            <div class="delivery-slots-grid">
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-1" value="15h00 – 16h00" checked>
                                    <label for="slot-1"><i class="ri-time-line"></i> 15h00 – 16h00</label>
                                </div>
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-2" value="16h00 – 17h00">
                                    <label for="slot-2"><i class="ri-time-line"></i> 16h00 – 17h00</label>
                                </div>
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-3" value="17h00 – 18h00">
                                    <label for="slot-3"><i class="ri-time-line"></i> 17h00 – 18h00</label>
                                </div>
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-4" value="18h00 – 19h00">
                                    <label for="slot-4"><i class="ri-time-line"></i> 18h00 – 19h00</label>
                                </div>
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-5" value="19h00 – 20h00">
                                    <label for="slot-5"><i class="ri-time-line"></i> 19h00 – 20h00</label>
                                </div>
                            </div>

                            <!-- Customer Delivery Form -->
                            <h4 class="delivery-section-title">
                                <i class="ri-map-pin-user-fill"></i> Vos coordonnées de livraison :
                            </h4>
                            <form class="delivery-form" id="delivery-info-form" onsubmit="return false;">
                                <div class="delivery-form-group">
                                    <label for="delivery-name">Nom complet <span class="required">*</span></label>
                                    <div class="delivery-input-wrapper">
                                        <i class="ri-user-line"></i>
                                        <input type="text" id="delivery-name" class="delivery-input" placeholder="Ex: Jean Kouassi" required autocomplete="name">
                                    </div>
                                    <span class="delivery-form-error" id="name-error">Veuillez indiquer votre nom complet.</span>
                                </div>

                                <div class="delivery-form-group">
                                    <label for="delivery-phone">Numéro WhatsApp / Téléphone <span class="required">*</span></label>
                                    <div class="delivery-input-wrapper">
                                        <i class="ri-phone-line"></i>
                                        <input type="tel" id="delivery-phone" class="delivery-input" placeholder="Ex: 07 87 50 13 12" required autocomplete="tel">
                                    </div>
                                    <span class="delivery-form-error" id="phone-error">Veuillez indiquer un numéro WhatsApp valide.</span>
                                </div>

                                <div class="delivery-form-group">
                                    <label for="delivery-location">Lieu de livraison à Yamoussoukro <span class="required">*</span></label>
                                    <div class="delivery-input-wrapper">
                                        <i class="ri-map-pin-line"></i>
                                        <input type="text" id="delivery-location" class="delivery-input" placeholder="Ex: Morofé, Assabou, 220 Logements, INP-HB..." required>
                                    </div>
                                    <span class="delivery-form-error" id="location-error">Veuillez préciser le quartier ou lieu de livraison.</span>
                                </div>

                                <div class="delivery-form-group">
                                    <label for="delivery-precision">Précision sur le lieu (optionnel)</label>
                                    <div class="delivery-input-wrapper">
                                        <i class="ri-information-line"></i>
                                        <input type="text" id="delivery-precision" class="delivery-input" placeholder="Ex: En face de la pharmacie, Villa 12, Étage 2...">
                                    </div>
                                </div>
                            </form>
                        </div>

                        <!-- ================= ÉTAPE 3 : RÉCAPITULATIF & WHATSAPP ================= -->
                        <div class="cart-view" id="cart-view-3">
                            <div class="recap-section">
                                <!-- Order Items Card -->
                                <div class="recap-card">
                                    <div class="recap-card__header">
                                        <h4 class="recap-card__title">
                                            <i class="ri-drinks-line"></i> Votre commande
                                        </h4>
                                        <button type="button" class="recap-card__edit-btn" id="recap-edit-cart-btn">Modifier</button>
                                    </div>
                                    <div class="recap-items-list" id="recap-items-container"></div>
                                    
                                    <div class="recap-total-box">
                                        <span class="recap-total-box__label">Total à payer</span>
                                        <span class="recap-total-box__amount" id="recap-total-val">0 FCFA</span>
                                    </div>
                                </div>

                                <!-- Delivery Details Card -->
                                <div class="recap-card">
                                    <div class="recap-card__header">
                                        <h4 class="recap-card__title">
                                            <i class="ri-truck-line"></i> Livraison
                                        </h4>
                                        <button type="button" class="recap-card__edit-btn" id="recap-edit-delivery-btn">Modifier</button>
                                    </div>
                                    <div class="recap-delivery-list">
                                        <div class="recap-delivery-item">
                                            <i class="ri-calendar-event-line"></i>
                                            <div>
                                                <strong>Date :</strong> <span id="recap-delivery-date">...</span>
                                            </div>
                                        </div>
                                        <div class="recap-delivery-item">
                                            <i class="ri-time-line"></i>
                                            <div>
                                                <strong>Créneau :</strong> <span id="recap-delivery-slot">15h00 – 16h00</span>
                                            </div>
                                        </div>
                                        <div class="recap-delivery-item">
                                            <i class="ri-map-pin-line"></i>
                                            <div>
                                                <strong>Lieu :</strong> <span id="recap-delivery-location">...</span>
                                            </div>
                                        </div>
                                        <div class="recap-delivery-item">
                                            <i class="ri-user-line"></i>
                                            <div>
                                                <strong>Client :</strong> <span id="recap-client-info">...</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Drawer Footer (Buttons) -->
                    <div class="cart-footer">
                        <!-- Step 1 Footer -->
                        <div id="cart-step1-footer">
                            <div class="cart-breakdown">
                                <div class="cart-breakdown__row">
                                    <span>Sous-total des produits</span>
                                    <span id="cart-subtotal-val">0 FCFA</span>
                                </div>
                                <div class="cart-breakdown__row">
                                    <span>Suppléments</span>
                                    <span id="cart-supplements-val">0 FCFA</span>
                                </div>
                                <div class="cart-breakdown__supplement-details" id="cart-supplement-breakdown" aria-live="polite" hidden></div>
                                <div class="cart-breakdown__row cart-breakdown__row--total">
                                    <span>Total commande</span>
                                    <span id="cart-total-val">0 FCFA</span>
                                </div>
                            </div>
                            <p class="order-closed-notice" id="orders-closed-notice" role="status" hidden></p>
                            <button type="button" class="cart-btn-primary" id="btn-to-step2">
                                Passer à la livraison <i class="ri-arrow-right-line"></i>
                            </button>
                        </div>

                        <!-- Step 2 Footer -->
                        <div id="cart-step2-footer" style="display:none;">
                            <button type="button" class="cart-btn-primary" id="btn-to-step3">
                                <span class="cart-btn-primary__label">Continuer vers le récapitulatif</span>
                                <span class="cart-btn-primary__label--compact">Voir le récapitulatif</span>
                                <span id="step2-btn-total"></span>
                                <i class="ri-arrow-right-line"></i>
                            </button>
                            <button type="button" class="cart-btn-secondary" id="btn-back-to-step1">
                                <i class="ri-arrow-left-line"></i> Revenir au panier
                            </button>
                        </div>

                        <!-- Step 3 Footer -->
                        <div id="cart-step3-footer" style="display:none;">
                            <button type="button" class="cart-btn-primary cart-btn-whatsapp" id="btn-submit-whatsapp">
                                <i class="ri-whatsapp-fill"></i> Commander via WhatsApp
                            </button>
                            <button type="button" class="cart-btn-secondary" id="btn-back-to-step2">
                                <i class="ri-arrow-left-line"></i> Revenir aux informations
                            </button>
                        </div>
                    </div>
                </aside>
            `;
      document.body.appendChild(drawerContainer);
    }
  }

  /*===================================================================
      ATTACHEMENT DES ÉVÉNEMENTS
    ===================================================================*/
  function setupEventListeners() {
    const navCartBtn = document.getElementById("nav-cart-btn");
    if (navCartBtn) navCartBtn.addEventListener("click", () => openDrawer());

    // Fermeture drawer
    const closeBtn = document.getElementById("cart-close-btn");
    const overlay = document.getElementById("cart-overlay");
    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    if (overlay) overlay.addEventListener("click", closeDrawer);

    // Touche Echap
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDrawer();
    });

    // Navigation Stepper cliquable
    const step1 = document.getElementById("step-indicator-1");
    const step2 = document.getElementById("step-indicator-2");
    const step3 = document.getElementById("step-indicator-3");

    if (step1) step1.addEventListener("click", () => goToStep(1));
    if (step2)
      step2.addEventListener("click", () => {
        if (state.items.length > 0) goToStep(2);
      });
    if (step3)
      step3.addEventListener("click", () => {
        if (
          state.items.length > 0 &&
          state.customer.fullName &&
          state.customer.phone &&
          state.customer.location
        ) {
          goToStep(3);
        }
      });

    // Boutons navigation drawer footer
    const btnToStep2 = document.getElementById("btn-to-step2");
    if (btnToStep2) {
      btnToStep2.addEventListener("click", () => {
        if (state.items.length === 0) return;
        if (getAvailableDeliverySlots().length === 0) {
          renderStep1();
          showToast(getOrdersClosedMessage());
          return;
        }
        goToStep(2);
      });
    }

    const btnBackToStep1 = document.getElementById("btn-back-to-step1");
    if (btnBackToStep1) {
      btnBackToStep1.addEventListener("click", () => {
        goToStep(1);
      });
    }

    const btnToStep3 = document.getElementById("btn-to-step3");
    if (btnToStep3) {
      btnToStep3.addEventListener("click", () => {
        validateAndProceedToStep3();
      });
    }

    const btnBackToStep2 = document.getElementById("btn-back-to-step2");
    if (btnBackToStep2) {
      btnBackToStep2.addEventListener("click", () => {
        goToStep(2);
      });
    }

    // Boutons de modification sur le récapitulatif
    const recapEditCart = document.getElementById("recap-edit-cart-btn");
    if (recapEditCart) {
      recapEditCart.addEventListener("click", () => {
        goToStep(1);
      });
    }

    const recapEditDelivery = document.getElementById(
      "recap-edit-delivery-btn",
    );
    if (recapEditDelivery) {
      recapEditDelivery.addEventListener("click", () => {
        goToStep(2);
      });
    }

    // Bouton final WhatsApp
    const btnSubmitWhatsApp = document.getElementById("btn-submit-whatsapp");
    if (btnSubmitWhatsApp) {
      btnSubmitWhatsApp.addEventListener("click", finalizeWhatsAppOrder);
    }

    // Bouton "Découvrir la carte" dans le panier vide
    const browseBtn = document.getElementById("cart-browse-menu-btn");
    if (browseBtn) {
      browseBtn.addEventListener("click", () => {
        closeDrawer();
        const productsSec = document.getElementById("products");
        if (productsSec) {
          productsSec.scrollIntoView({ behavior: "smooth" });
        }
      });
    }

    // Écoute des créneaux
    const slotRadios = document.querySelectorAll('input[name="delivery-slot"]');
    slotRadios.forEach((radio) => {
      radio.addEventListener("change", (e) => {
        if (e.target.checked) {
          state.deliverySlot = e.target.value;
          saveState();
        }
      });
    });

    // Délégation d'événements pour les articles du panier
    const listEl = document.getElementById("cart-items-list");
    if (listEl) {
      listEl.addEventListener("click", (e) => {
        const target = e.target.closest("button");
        if (!target) return;

        const lineKey = target.dataset.lineKey;
        if (target.classList.contains("js-qty-plus")) {
          updateItemQty(lineKey, 1);
        } else if (target.classList.contains("js-qty-minus")) {
          updateItemQty(lineKey, -1);
        } else if (target.classList.contains("js-remove-item")) {
          removeItem(lineKey);
        } else if (target.classList.contains("js-edit-item-supplements")) {
          const itemCard = target.closest(".cart-item");
          const editor = itemCard?.querySelector(".cart-item__customizer");
          if (!editor) return;

          editor.hidden = !editor.hidden;
          target.setAttribute("aria-expanded", String(!editor.hidden));
          if (!editor.hidden) {
            editor.querySelector('input[type="checkbox"]')?.focus();
          }
        } else if (target.classList.contains("js-apply-item-supplements")) {
          const itemCard = target.closest(".cart-item");
          const quantityInput = itemCard?.querySelector(
            ".js-supplement-apply-quantity",
          );
          if (!itemCard || !quantityInput) return;

          const supplements = {};
          itemCard
            .querySelectorAll("[data-cart-supplement]")
            .forEach((input) => {
              supplements[input.dataset.cartSupplement] = input.checked ? 1 : 0;
            });
          applyItemSupplements(lineKey, quantityInput.value, supplements);
        }
      });
    }

    // Suppléments : Checkboxes & Steppers
    const chantillyCheck = document.getElementById("supp-chantilly-check");
    const tapiocaCheck = document.getElementById("supp-tapioca-check");

    if (chantillyCheck) {
      chantillyCheck.addEventListener("change", (e) => {
        toggleSupplement("chantilly", e.target.checked);
      });
    }

    if (tapiocaCheck) {
      tapiocaCheck.addEventListener("change", (e) => {
        toggleSupplement("tapioca", e.target.checked);
      });
    }

    document.querySelectorAll(".js-supp-plus").forEach((btn) => {
      btn.addEventListener("click", () => {
        changeSupplementQty(btn.dataset.type, 1);
      });
    });

    document.querySelectorAll(".js-supp-minus").forEach((btn) => {
      btn.addEventListener("click", () => {
        changeSupplementQty(btn.dataset.type, -1);
      });
    });

    // Boutons "Ajouter au panier" sur la page
    bindAddToCartButtons();
  }

  function bindAddToCartButtons() {
    document.querySelectorAll(".product-card").forEach((card) => {
      const button = card.querySelector(".js-add-to-cart");
      if (!button) return;

      const addProduct = () => {
        const selectedSupplements = {};
        card.querySelectorAll("[data-supplement]").forEach((input) => {
          selectedSupplements[input.dataset.supplement] = input.checked ? 1 : 0;
        });

        addItem({
          id: button.dataset.id,
          name: button.dataset.name,
          price: Number(button.dataset.price),
          img: button.dataset.img,
          category: button.dataset.category,
          supplements: selectedSupplements,
        });
      };

      button.addEventListener("click", (e) => {
        e.preventDefault();
        addProduct();
      });

      card.addEventListener("click", (event) => {
        if (!window.matchMedia("(max-width: 640px)").matches) return;
        if (
          event.target.closest(
            "button, a, input, label, .product-card__addons",
          )
        ) {
          return;
        }
        addProduct();
      });

      const minusButton = card.querySelector(".js-product-minus");
      if (minusButton) {
        minusButton.addEventListener("click", (event) => {
          event.stopPropagation();
          removeOneProduct(button.dataset.id);
        });
      }
    });
  }

  function injectProductControls() {
    document.querySelectorAll(".product-card").forEach((card) => {
      const button = card.querySelector(".js-add-to-cart");
      if (!button) return;

      const allowedSupplements = (button.dataset.supplements || "")
        .split(/\s+/)
        .filter((type) => SUPPLEMENT_LABELS[type]);
      if (allowedSupplements.length > 0) {
        const options = document.createElement("div");
        options.className = "product-card__addons";
        options.setAttribute("aria-label", `Suppléments pour ${button.dataset.name}`);
        options.innerHTML = allowedSupplements
          .map(
            (type) => `
              <label class="product-addon" title="${SUPPLEMENT_LABELS[type]} +${SUPPLEMENT_PRICES[type]} FCFA">
                <input type="checkbox" data-supplement="${type}">
                <span>${SUPPLEMENT_CARD_LABELS[type]}</span>
                <strong>+${SUPPLEMENT_PRICES[type]} F</strong>
              </label>
            `,
          )
          .join("");
        button.insertAdjacentElement("beforebegin", options);

        const priceElement = card.querySelector(".product-card__price");
        const descriptionElement = card.querySelector(
          ".product-card__description",
        );
        const imageElement = card.querySelector(".product-card__image");
        const basePrice = Number(button.dataset.price) || 0;
        if (descriptionElement) {
          descriptionElement.dataset.baseDescription =
            descriptionElement.textContent.trim();
        }
        if (priceElement) {
          priceElement.dataset.basePrice = String(basePrice);
          priceElement.setAttribute("aria-live", "polite");

          card.querySelectorAll("[data-supplement]").forEach((input) => {
            input.addEventListener("change", () => {
              const supplementsTotal = Array.from(
                card.querySelectorAll("[data-supplement]:checked"),
              ).reduce(
                (total, supplementInput) =>
                  total +
                  (SUPPLEMENT_PRICES[supplementInput.dataset.supplement] || 0),
                0,
              );
              priceElement.textContent =
                (basePrice + supplementsTotal).toLocaleString("fr-FR") + " F";

              if (descriptionElement) {
                const baseDescription =
                  descriptionElement.dataset.baseDescription || "";
                const chantillySelected = card.querySelector(
                  '[data-supplement="chantilly"]:checked',
                );
                descriptionElement.textContent =
                  baseDescription +
                  (chantillySelected ? " + chantilly" : "");
              }

              if (imageElement) {
                const selectedSupplements = {};
                card
                  .querySelectorAll("[data-supplement]")
                  .forEach((supplementInput) => {
                    selectedSupplements[supplementInput.dataset.supplement] =
                      supplementInput.checked ? 1 : 0;
                  });
                updateImageSource(
                  imageElement,
                  getProductImage(
                    button.dataset.id,
                    selectedSupplements,
                    button.dataset.img,
                  ),
                );
              }
            });
          });
        }
      }

      const quantity = document.createElement("div");
      quantity.className = "product-card__quantity";
      quantity.dataset.productId = button.dataset.id;
      quantity.innerHTML = `
        <button type="button" class="product-card__quantity-minus js-product-minus" aria-label="Retirer une unité de ${button.dataset.name}" disabled>−</button>
        <span class="product-card__quantity-value" aria-live="polite">0</span>
        <span class="product-card__quantity-label">au panier</span>
      `;
      button.insertAdjacentElement("beforebegin", quantity);
    });
  }

  /*===================================================================
      INITIALISATION
    ===================================================================*/
  function init() {
    loadState();
    injectCartElements();
    injectProductControls();
    setupEventListeners();
    updateOrderAvailability();
    updateUI();
    window.setInterval(updateOrderAvailability, 60_000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // Exposer l'API du panier globalement
  window.DaremaCart = {
    addItem,
    removeItem,
    updateItemQty,
    toggleSupplement,
    changeSupplementQty,
    openDrawer,
    closeDrawer,
    goToStep,
    calculateDeliveryDate,
    formatDeliveryDate,
    getAvailableDeliverySlots,
    generateWhatsAppMessage,
    getState: () => ({ ...state }),
  };
})();
