/**
 * DAREMA TEA — Moteur de Panier & Précommande en ligne
 * Yamoussoukro, Côte d'Ivoire
 */

(function () {
    'use strict';

    // Constantes métier
    const WHATSAPP_NUMBER = '2250787501312';
    const SUPPLEMENT_PRICES = {
        chantilly: 500,
        tapioca: 500
    };
    const ORDER_TIME_ZONE = 'Africa/Abidjan';
    const ORDER_OPEN_HOUR = 13;
    const ORDER_CLOSE_HOUR = 19;
    const ORDER_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
        timeZone: ORDER_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
    });

    // État du panier & commande
    const state = {
        items: [],
        supplements: {
            chantilly: 0,
            tapioca: 0
        },
        customer: {
            fullName: '',
            phone: '',
            location: '',
            precision: ''
        },
        deliverySlot: '13h00 – 14h00',
        currentStep: 1 // 1: Panier, 2: Livraison, 3: Récapitulatif
    };

    // Stockage local
    const STORAGE_KEY = 'darema_tea_order_v1';

    function saveState() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                items: state.items,
                supplements: state.supplements,
                customer: state.customer,
                deliverySlot: state.deliverySlot
            }));
        } catch (e) {
            console.warn('Impossible de sauvegarder le panier dans localStorage', e);
        }
    }

    function loadState() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const data = JSON.parse(raw);
                if (Array.isArray(data.items)) state.items = data.items;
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
            console.warn('Erreur lors du chargement du panier depuis localStorage', e);
        }
    }

    /*===================================================================
      4. RÈGLES MÉTIER : CALCUL AUTOMATIQUE DE LA DATE DE LIVRAISON
      - Lundi au vendredi -> livraison le lendemain
      - Samedi -> livraison lundi (dimanche non travaillé)
      - Dimanche -> livraison lundi
    ===================================================================*/
    function calculateDeliveryDate(orderDate = new Date()) {
        const d = new Date(orderDate);
        const day = d.getDay(); // 0: Dimanche, 1: Lundi, ..., 6: Samedi
        
        let daysToAdd = 1;
        if (day === 6) {
            // Samedi -> Livraison lundi (+2 jours)
            daysToAdd = 2;
        } else {
            // Dimanche -> Lundi (+1 jour)
            // Lundi -> Mardi (+1 jour)
            // Mardi -> Mercredi (+1 jour)
            // Mercredi -> Jeudi (+1 jour)
            // Jeudi -> Vendredi (+1 jour)
            // Vendredi -> Samedi (+1 jour)
            daysToAdd = 1;
        }

        const deliveryDate = new Date(d);
        deliveryDate.setDate(deliveryDate.getDate() + daysToAdd);
        return deliveryDate;
    }

    function formatDeliveryDate(date) {
        const formatted = date.toLocaleDateString('fr-FR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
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
        return items.reduce((acc, item) => acc + (item.price * item.quantity), 0);
    }

    function calculateSupplementsTotal(supplements) {
        const chantilly = (supplements.chantilly || 0) * SUPPLEMENT_PRICES.chantilly;
        const tapioca = (supplements.tapioca || 0) * SUPPLEMENT_PRICES.tapioca;
        return chantilly + tapioca;
    }

    function calculateTotal(items, supplements, deliveryFee = 0) {
        return calculateSubtotal(items) + calculateSupplementsTotal(supplements) + deliveryFee;
    }

    function getOrderSchedule(now = new Date()) {
        const parts = Object.fromEntries(
            ORDER_TIME_FORMATTER.formatToParts(now)
                .filter(part => part.type !== 'literal')
                .map(part => [part.type, Number(part.value)])
        );
        const localNow = Date.UTC(
            parts.year,
            parts.month - 1,
            parts.day,
            parts.hour,
            parts.minute,
            parts.second
        );
        const secondsToday = parts.hour * 3600 + parts.minute * 60 + parts.second;
        const isOpen = secondsToday >= ORDER_OPEN_HOUR * 3600
            && secondsToday < ORDER_CLOSE_HOUR * 3600;
        const boundaryHour = isOpen ? ORDER_CLOSE_HOUR : ORDER_OPEN_HOUR;
        const boundaryDate = new Date(localNow);

        if (!isOpen && secondsToday >= ORDER_CLOSE_HOUR * 3600) {
            boundaryDate.setUTCDate(boundaryDate.getUTCDate() + 1);
        }

        boundaryDate.setUTCHours(boundaryHour, 0, 0, 0);

        return {
            isOpen,
            secondsRemaining: Math.max(0, Math.floor((boundaryDate.getTime() - localNow) / 1000))
        };
    }

    function formatCountdown(totalSeconds) {
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;
        return [hours, minutes, seconds]
            .map(value => String(value).padStart(2, '0'))
            .join(':');
    }

    function updateOrderHours() {
        const schedule = getOrderSchedule();
        const status = document.getElementById('order-hours');
        const addButtons = document.querySelectorAll('.js-add-to-cart');

        addButtons.forEach(button => {
            button.disabled = !schedule.isOpen;
            button.setAttribute('aria-disabled', String(!schedule.isOpen));
        });

        if (status) {
            status.classList.toggle('is-open', schedule.isOpen);
            status.classList.toggle('is-closed', !schedule.isOpen);
            status.textContent = schedule.isOpen
                ? `Commandes ouvertes · fermeture dans ${formatCountdown(schedule.secondsRemaining)} (jusqu’à 19 h)`
                : `Commandes fermées · réouverture dans ${formatCountdown(schedule.secondsRemaining)} (à 13 h)`;
        }
    }

    function getTotalItemCount() {
        return state.items.reduce((acc, item) => acc + item.quantity, 0);
    }

    function formatMoney(amount) {
        return amount.toLocaleString('fr-FR') + ' FCFA';
    }

    /*===================================================================
      7. GÉNÉRATION DU MESSAGE WHATSAPP
    ===================================================================*/
    function generateWhatsAppMessage(order) {
        let msg = '*NOUVELLE COMMANDE — DAREMA TEA*\n\n';

        msg += '*CLIENT*\n';
        msg += `Nom : ${order.customer.fullName.trim()}\n`;
        msg += `Téléphone : ${order.customer.phone.trim()}\n\n`;

        msg += '*COMMANDE*\n';
        order.items.forEach(item => {
            const itemSubtotal = (item.price * item.quantity).toLocaleString('fr-FR');
            msg += `- ${item.name} × ${item.quantity} — ${itemSubtotal} FCFA\n`;
        });

        const hasTapioca = (order.supplements.tapioca || 0) > 0;
        const hasChantilly = (order.supplements.chantilly || 0) > 0;

        if (hasTapioca || hasChantilly) {
            msg += '\n*SUPPLÉMENTS*\n';
            if (hasTapioca) {
                const tapTotal = (order.supplements.tapioca * SUPPLEMENT_PRICES.tapioca).toLocaleString('fr-FR');
                msg += `- Perles de tapioca × ${order.supplements.tapioca} — ${tapTotal} FCFA\n`;
            }
            if (hasChantilly) {
                const chanTotal = (order.supplements.chantilly * SUPPLEMENT_PRICES.chantilly).toLocaleString('fr-FR');
                msg += `- Chantilly × ${order.supplements.chantilly} — ${chanTotal} FCFA\n`;
            }
        }

        msg += `\n*TOTAL : ${order.total.toLocaleString('fr-FR')} FCFA*\n\n`;

        msg += '*LIVRAISON*\n';
        msg += `Date : ${order.deliveryDate}\n`;
        msg += `Heure : ${order.deliverySlot}\n`;
        const loc = order.customer.precision && order.customer.precision.trim().length > 0
            ? `${order.customer.location.trim()} (${order.customer.precision.trim()})`
            : order.customer.location.trim();
        msg += `Lieu : Yamoussoukro — ${loc}`;

        return msg;
    }

    /*===================================================================
      ACTIONS SUR LE PANIER
    ===================================================================*/
    function addItem(product) {
        if (!getOrderSchedule().isOpen) {
            updateOrderHours();
            showToast('Les commandes sont ouvertes de 13 h à 19 h.');
            return;
        }

        const existingIndex = state.items.findIndex(item => item.id === product.id);
        if (existingIndex > -1) {
            state.items[existingIndex].quantity += 1;
        } else {
            state.items.push({
                id: product.id,
                name: product.name,
                price: Number(product.price) || 0,
                img: product.img || 'assets/img/drink-boba-tea.png',
                quantity: 1,
                category: product.category || 'Bubble Tea'
            });
        }
        saveState();
        updateUI();
        showToast(`✓ ${product.name} ajouté au panier !`);
        triggerBadgeAnimation();
    }

    function updateItemQty(productId, delta) {
        const item = state.items.find(i => i.id === productId);
        if (!item) return;

        item.quantity += delta;
        if (item.quantity <= 0) {
            removeItem(productId);
            return;
        }
        saveState();
        updateUI();
    }

    function removeItem(productId) {
        state.items = state.items.filter(i => i.id !== productId);
        saveState();
        updateUI();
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
    function openDrawer(step = 1) {
        goToStep(step);
        const drawer = document.getElementById('cart-drawer');
        const overlay = document.getElementById('cart-overlay');
        if (drawer && overlay) {
            drawer.classList.add('active');
            overlay.classList.add('active');
            document.body.style.overflow = 'hidden'; // Empêcher le scroll sous le drawer
        }
    }

    function closeDrawer() {
        const drawer = document.getElementById('cart-drawer');
        const overlay = document.getElementById('cart-overlay');
        if (drawer && overlay) {
            drawer.classList.remove('active');
            overlay.classList.remove('active');
            document.body.style.overflow = '';
        }
    }

    function goToStep(step) {
        state.currentStep = step;

        // Mise à jour de la barre de progression
        const step1 = document.getElementById('step-indicator-1');
        const step2 = document.getElementById('step-indicator-2');
        const step3 = document.getElementById('step-indicator-3');
        const progressBar = document.getElementById('steps-progress-bar');

        [step1, step2, step3].forEach(el => el && el.classList.remove('active', 'completed'));

        if (step === 1) {
            if (step1) step1.classList.add('active');
            if (progressBar) progressBar.style.width = '0%';
        } else if (step === 2) {
            if (step1) step1.classList.add('completed');
            if (step2) step2.classList.add('active');
            if (progressBar) progressBar.style.width = '45%';
        } else if (step === 3) {
            if (step1) step1.classList.add('completed');
            if (step2) step2.classList.add('completed');
            if (step3) step3.classList.add('active');
            if (progressBar) progressBar.style.width = '90%';
        }

        // Affichage des vues
        const view1 = document.getElementById('cart-view-1');
        const view2 = document.getElementById('cart-view-2');
        const view3 = document.getElementById('cart-view-3');

        if (view1) view1.classList.toggle('active', step === 1);
        if (view2) view2.classList.toggle('active', step === 2);
        if (view3) view3.classList.toggle('active', step === 3);

        // Scroll en haut du drawer
        const body = document.querySelector('.cart-body');
        if (body) body.scrollTop = 0;

        renderCurrentStep();
    }

    /*===================================================================
      RENDU INTERFACE (UI)
    ===================================================================*/
    function updateUI() {
        updateBadges();
        renderCurrentStep();
    }

    function updateBadges() {
        const count = getTotalItemCount();
        const total = calculateTotal(state.items, state.supplements);

        // Header badge
        const navBadge = document.getElementById('nav-cart-badge');
        if (navBadge) {
            navBadge.textContent = count;
            navBadge.style.display = count > 0 ? 'inline-flex' : 'none';
        }

        // Header count dans le drawer
        const headerCount = document.getElementById('cart-header-count');
        if (headerCount) {
            headerCount.textContent = count > 0 ? `(${count} article${count > 1 ? 's' : ''})` : '';
        }
    }

    function triggerBadgeAnimation() {
        const badges = document.querySelectorAll('.nav__cart-badge');
        badges.forEach(b => {
            b.classList.remove('cart-badge-bounce');
            void b.offsetWidth; // trigger reflow
            b.classList.add('cart-badge-bounce');
        });
    }

    function renderCurrentStep() {
        if (state.currentStep === 1) renderStep1();
        if (state.currentStep === 2) renderStep2();
        if (state.currentStep === 3) renderStep3();
    }

    /* Étape 1 : Panier */
    function renderStep1() {
        const listEl = document.getElementById('cart-items-list');
        const emptyEl = document.getElementById('cart-empty-state');
        const footerEl = document.getElementById('cart-step1-footer');
        const supplementsEl = document.getElementById('cart-supplements-section');

        const subtotal = calculateSubtotal(state.items);
        const suppTotal = calculateSupplementsTotal(state.supplements);
        const total = calculateTotal(state.items, state.supplements);

        if (state.items.length === 0) {
            if (listEl) listEl.style.display = 'none';
            if (supplementsEl) supplementsEl.style.display = 'none';
            if (emptyEl) emptyEl.style.display = 'block';
            if (footerEl) footerEl.style.display = 'none';
            return;
        }

        if (emptyEl) emptyEl.style.display = 'none';
        if (listEl) listEl.style.display = 'flex';
        if (supplementsEl) supplementsEl.style.display = 'block';
        if (footerEl) footerEl.style.display = 'block';

        // Rendu des articles
        if (listEl) {
            listEl.innerHTML = state.items.map(item => `
                <div class="cart-item" data-id="${item.id}">
                    <div class="cart-item__img-box">
                        <img src="${item.img}" alt="${item.name}" class="cart-item__img">
                    </div>
                    <div class="cart-item__details">
                        <h4 class="cart-item__name">${item.name}</h4>
                        <span class="cart-item__unit-price">${formatMoney(item.price)} l'unité</span>
                        <div class="cart-item__stepper">
                            <button type="button" class="cart-stepper__btn js-qty-minus" data-id="${item.id}" aria-label="Diminuer">−</button>
                            <span class="cart-stepper__qty">${item.quantity}</span>
                            <button type="button" class="cart-stepper__btn js-qty-plus" data-id="${item.id}" aria-label="Augmenter">+</button>
                        </div>
                    </div>
                    <div class="cart-item__right">
                        <span class="cart-item__subtotal">${formatMoney(item.price * item.quantity)}</span>
                        <button type="button" class="cart-item__remove js-remove-item" data-id="${item.id}" title="Supprimer">
                            <i class="ri-delete-bin-line"></i>
                        </button>
                    </div>
                </div>
            `).join('');
        }

        // Rendu des suppléments
        const chantillyCheckbox = document.getElementById('supp-chantilly-check');
        const tapiocaCheckbox = document.getElementById('supp-tapioca-check');
        const chantillyQty = document.getElementById('supp-chantilly-qty');
        const tapiocaQty = document.getElementById('supp-tapioca-qty');

        if (chantillyCheckbox) chantillyCheckbox.checked = (state.supplements.chantilly || 0) > 0;
        if (tapiocaCheckbox) tapiocaCheckbox.checked = (state.supplements.tapioca || 0) > 0;
        if (chantillyQty) chantillyQty.textContent = state.supplements.chantilly || 0;
        if (tapiocaQty) tapiocaQty.textContent = state.supplements.tapioca || 0;

        // Breakdown step 1
        const subtotalEl = document.getElementById('cart-subtotal-val');
        const suppValEl = document.getElementById('cart-supplements-val');
        const totalEl = document.getElementById('cart-total-val');

        if (subtotalEl) subtotalEl.textContent = formatMoney(subtotal);
        if (suppValEl) suppValEl.textContent = suppTotal > 0 ? `+ ${formatMoney(suppTotal)}` : '0 FCFA';
        if (totalEl) totalEl.textContent = formatMoney(total);
    }

    /* Étape 2 : Livraison & Précommande */
    function renderStep2() {
        const nextDeliveryDate = calculateDeliveryDate();
        const formattedDate = formatDeliveryDate(nextDeliveryDate);

        // Date calculée
        const dateEl = document.getElementById('delivery-date-display');
        if (dateEl) {
            dateEl.textContent = formattedDate;
        }

        // Pré-remplissage des inputs formulaire
        const inputName = document.getElementById('delivery-name');
        const inputPhone = document.getElementById('delivery-phone');
        const inputLocation = document.getElementById('delivery-location');
        const inputPrecision = document.getElementById('delivery-precision');

        if (inputName && !inputName.value) inputName.value = state.customer.fullName;
        if (inputPhone && !inputPhone.value) inputPhone.value = state.customer.phone;
        if (inputLocation && !inputLocation.value) inputLocation.value = state.customer.location;
        if (inputPrecision && !inputPrecision.value) inputPrecision.value = state.customer.precision;

        // Créneau sélectionné
        const slotRadios = document.querySelectorAll('input[name="delivery-slot"]');
        slotRadios.forEach(radio => {
            radio.checked = (radio.value === state.deliverySlot);
        });

        // Total dans le bouton step 2
        const total = calculateTotal(state.items, state.supplements);
        const btnTotal = document.getElementById('step2-btn-total');
        if (btnTotal) btnTotal.textContent = `(${formatMoney(total)})`;
    }

    /* Étape 3 : Récapitulatif Final & WhatsApp */
    function renderStep3() {
        const nextDeliveryDate = calculateDeliveryDate();
        const formattedDate = formatDeliveryDate(nextDeliveryDate);
        const total = calculateTotal(state.items, state.supplements);

        // Liste des articles récap
        const recapItemsEl = document.getElementById('recap-items-container');
        if (recapItemsEl) {
            let html = state.items.map(item => `
                <div class="recap-item-row">
                    <span class="recap-item-row__name">${item.name} × ${item.quantity}</span>
                    <span class="recap-item-row__dots"></span>
                    <span class="recap-item-row__price">${formatMoney(item.price * item.quantity)}</span>
                </div>
            `).join('');

            // Suppléments si présents
            if (state.supplements.tapioca > 0) {
                html += `
                    <div class="recap-item-row">
                        <span class="recap-item-row__name">Perles de tapioca × ${state.supplements.tapioca}</span>
                        <span class="recap-item-row__dots"></span>
                        <span class="recap-item-row__price">+ ${formatMoney(state.supplements.tapioca * SUPPLEMENT_PRICES.tapioca)}</span>
                    </div>
                `;
            }
            if (state.supplements.chantilly > 0) {
                html += `
                    <div class="recap-item-row">
                        <span class="recap-item-row__name">Chantilly × ${state.supplements.chantilly}</span>
                        <span class="recap-item-row__dots"></span>
                        <span class="recap-item-row__price">+ ${formatMoney(state.supplements.chantilly * SUPPLEMENT_PRICES.chantilly)}</span>
                    </div>
                `;
            }

            recapItemsEl.innerHTML = html;
        }

        // Total récapitulatif
        const recapTotalEl = document.getElementById('recap-total-val');
        if (recapTotalEl) recapTotalEl.textContent = formatMoney(total);

        // Infos livraison récap
        const recapDateEl = document.getElementById('recap-delivery-date');
        const recapSlotEl = document.getElementById('recap-delivery-slot');
        const recapLocEl = document.getElementById('recap-delivery-location');
        const recapClientEl = document.getElementById('recap-client-info');

        if (recapDateEl) recapDateEl.textContent = formattedDate;
        if (recapSlotEl) recapSlotEl.textContent = state.deliverySlot;

        if (recapLocEl) {
            const prec = state.customer.precision && state.customer.precision.trim() 
                ? ` (${state.customer.precision.trim()})` 
                : '';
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
        const inputName = document.getElementById('delivery-name');
        const inputPhone = document.getElementById('delivery-phone');
        const inputLocation = document.getElementById('delivery-location');
        const inputPrecision = document.getElementById('delivery-precision');

        const nameError = document.getElementById('name-error');
        const phoneError = document.getElementById('phone-error');
        const locationError = document.getElementById('location-error');

        let isValid = true;

        // Nom
        const nameVal = inputName ? inputName.value.trim() : '';
        if (!nameVal) {
            if (nameError) nameError.classList.add('visible');
            if (inputName) inputName.focus();
            isValid = false;
        } else {
            if (nameError) nameError.classList.remove('visible');
        }

        // Téléphone
        const phoneVal = inputPhone ? inputPhone.value.trim() : '';
        if (!phoneVal || phoneVal.length < 8) {
            if (phoneError) phoneError.classList.add('visible');
            if (isValid && inputPhone) inputPhone.focus();
            isValid = false;
        } else {
            if (phoneError) phoneError.classList.remove('visible');
        }

        // Lieu
        const locationVal = inputLocation ? inputLocation.value.trim() : '';
        if (!locationVal) {
            if (locationError) locationError.classList.add('visible');
            if (isValid && inputLocation) inputLocation.focus();
            isValid = false;
        } else {
            if (locationError) locationError.classList.remove('visible');
        }

        if (!isValid) return;

        // Enregistrer dans le state
        state.customer.fullName = nameVal;
        state.customer.phone = phoneVal;
        state.customer.location = locationVal;
        state.customer.precision = inputPrecision ? inputPrecision.value.trim() : '';

        // Récupérer le créneau
        const selectedSlot = document.querySelector('input[name="delivery-slot"]:checked');
        if (selectedSlot) {
            state.deliverySlot = selectedSlot.value;
        }

        saveState();
        goToStep(3);
    }

    /*===================================================================
      FINALISATION ET ENVOI WHATSAPP
    ===================================================================*/
    function finalizeWhatsAppOrder() {
        if (!getOrderSchedule().isOpen) {
            updateOrderHours();
            showToast('Les commandes sont fermées. Revenez à partir de 13 h.');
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
            total: total
        };

        const message = generateWhatsAppMessage(orderData);
        const encoded = encodeURIComponent(message);
        const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encoded}`;

        // Ouvrir WhatsApp
        window.open(url, '_blank');

        // Notification de confirmation
        showToast('Commande transmise à WhatsApp ! Merci pour votre confiance ♡');
    }

    /*===================================================================
      TOAST NOTIFICATION
    ===================================================================*/
    let toastTimeout = null;
    function showToast(message) {
        let toast = document.getElementById('cart-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'cart-toast';
            toast.className = 'cart-toast';
            toast.setAttribute('role', 'status');
            toast.setAttribute('aria-live', 'polite');
            toast.innerHTML = `
                <i class="ri-checkbox-circle-fill cart-toast__icon"></i>
                <span id="cart-toast-msg"></span>
                <span class="cart-toast__action" id="cart-toast-action">Voir</span>
            `;
            document.body.appendChild(toast);

            toast.querySelector('#cart-toast-action').addEventListener('click', () => {
                openDrawer(1);
            });
        }

        const msgEl = document.getElementById('cart-toast-msg');
        if (msgEl) msgEl.textContent = message;

        toast.classList.add('active');

        if (toastTimeout) clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            toast.classList.remove('active');
        }, 3200);
    }

    /*===================================================================
      INJECTION DU HTML DU DRAWER ET DU PANIER
    ===================================================================*/
    function injectCartElements() {
        // Bouton Panier dans le Header
        const navButtons = document.querySelector('.nav__buttons');
        if (navButtons && !document.getElementById('nav-cart-btn')) {
            const navCartBtn = document.createElement('button');
            navCartBtn.type = 'button';
            navCartBtn.id = 'nav-cart-btn';
            navCartBtn.className = 'nav__cart-btn';
            navCartBtn.setAttribute('aria-label', 'Voir le panier');
            navCartBtn.innerHTML = `
                <i class="ri-shopping-bag-3-line"></i>
                <span class="nav__cart-badge" id="nav-cart-badge" style="display:none;">0</span>
            `;
            navButtons.insertBefore(navCartBtn, navButtons.firstChild);
        }

        // 3. Overlay & Drawer
        if (!document.getElementById('cart-drawer')) {
            const drawerContainer = document.createElement('div');
            drawerContainer.innerHTML = `
                <div class="cart-overlay" id="cart-overlay"></div>
                <aside class="cart-drawer" id="cart-drawer" role="dialog" aria-modal="true" aria-label="Panier de commande">
                    <!-- Drawer Header -->
                    <div class="cart-header">
                        <div class="cart-header__top">
                            <div class="cart-header__title-group">
                                <i class="ri-drinks-2-fill cart-header__icon"></i>
                                <h3 class="cart-header__title">Précommande DAREMA</h3>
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
                                <p class="cart-empty__text">Laissez-vous tenter par nos Bubble Teas artisanaux et boissons gourmandes préparées à Yamoussoukro !</p>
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
                                        <i class="ri-sparkling-fill"></i> Personnalisez vos boissons
                                    </h4>
                                    <p class="cart-supplements__subtitle">Ajoutez des toppings gourmands à votre commande :</p>
                                </div>

                                <div class="cart-supplements__list">
                                    <!-- Chantilly -->
                                    <div class="cart-supplement-card" id="supp-card-chantilly">
                                        <div class="cart-supplement-card__left">
                                            <input type="checkbox" id="supp-chantilly-check" class="cart-supplement-card__checkbox">
                                            <div class="cart-supplement-card__info">
                                                <span class="cart-supplement-card__name">Chantilly Gourmande</span>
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
                            <!-- Preorder info notice -->
                            <div class="delivery-notice">
                                <i class="ri-time-line delivery-notice__icon"></i>
                                <p class="delivery-notice__text">
                                    <strong>Système de précommande :</strong> Nos thés et perles de tapioca sont cuisinés chaque matin. Toute commande est livrée le lendemain (du lundi au samedi).
                                </p>
                            </div>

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
                                    <input type="radio" name="delivery-slot" id="slot-1" value="13h00 – 14h00" checked>
                                    <label for="slot-1"><i class="ri-time-line"></i> 13h00 – 14h00</label>
                                </div>
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-2" value="14h00 – 15h00">
                                    <label for="slot-2"><i class="ri-time-line"></i> 14h00 – 15h00</label>
                                </div>
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-3" value="15h00 – 16h00">
                                    <label for="slot-3"><i class="ri-time-line"></i> 15h00 – 16h00</label>
                                </div>
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-4" value="16h00 – 17h00">
                                    <label for="slot-4"><i class="ri-time-line"></i> 16h00 – 17h00</label>
                                </div>
                                <div class="delivery-slot-item">
                                    <input type="radio" name="delivery-slot" id="slot-5" value="17h00 – 18h00">
                                    <label for="slot-5"><i class="ri-time-line"></i> 17h00 – 18h00</label>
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
                                                <strong>Créneau :</strong> <span id="recap-delivery-slot">13h00 – 14h00</span>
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
                                    <span>Sous-total Bubble Teas</span>
                                    <span id="cart-subtotal-val">0 FCFA</span>
                                </div>
                                <div class="cart-breakdown__row">
                                    <span>Suppléments</span>
                                    <span id="cart-supplements-val">0 FCFA</span>
                                </div>
                                <div class="cart-breakdown__row cart-breakdown__row--total">
                                    <span>Total précommande</span>
                                    <span id="cart-total-val">0 FCFA</span>
                                </div>
                            </div>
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
        const navCartBtn = document.getElementById('nav-cart-btn');
        if (navCartBtn) navCartBtn.addEventListener('click', () => openDrawer(1));

        // Fermeture drawer
        const closeBtn = document.getElementById('cart-close-btn');
        const overlay = document.getElementById('cart-overlay');
        if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
        if (overlay) overlay.addEventListener('click', closeDrawer);

        // Touche Echap
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') closeDrawer();
        });

        // Navigation Stepper cliquable
        const step1 = document.getElementById('step-indicator-1');
        const step2 = document.getElementById('step-indicator-2');
        const step3 = document.getElementById('step-indicator-3');

        if (step1) step1.addEventListener('click', () => goToStep(1));
        if (step2) step2.addEventListener('click', () => {
            if (state.items.length > 0) goToStep(2);
        });
        if (step3) step3.addEventListener('click', () => {
            if (state.items.length > 0 && state.customer.fullName && state.customer.phone && state.customer.location) {
                goToStep(3);
            }
        });

        // Boutons navigation drawer footer
        const btnToStep2 = document.getElementById('btn-to-step2');
        if (btnToStep2) {
            btnToStep2.addEventListener('click', () => {
                if (state.items.length === 0) return;
                goToStep(2);
                const f1 = document.getElementById('cart-step1-footer');
                const f2 = document.getElementById('cart-step2-footer');
                const f3 = document.getElementById('cart-step3-footer');
                if (f1) f1.style.display = 'none';
                if (f2) f2.style.display = 'block';
                if (f3) f3.style.display = 'none';
            });
        }

        const btnBackToStep1 = document.getElementById('btn-back-to-step1');
        if (btnBackToStep1) {
            btnBackToStep1.addEventListener('click', () => {
                goToStep(1);
                const f1 = document.getElementById('cart-step1-footer');
                const f2 = document.getElementById('cart-step2-footer');
                const f3 = document.getElementById('cart-step3-footer');
                if (f1) f1.style.display = 'block';
                if (f2) f2.style.display = 'none';
                if (f3) f3.style.display = 'none';
            });
        }

        const btnToStep3 = document.getElementById('btn-to-step3');
        if (btnToStep3) {
            btnToStep3.addEventListener('click', () => {
                validateAndProceedToStep3();
                if (state.currentStep === 3) {
                    const f1 = document.getElementById('cart-step1-footer');
                    const f2 = document.getElementById('cart-step2-footer');
                    const f3 = document.getElementById('cart-step3-footer');
                    if (f1) f1.style.display = 'none';
                    if (f2) f2.style.display = 'none';
                    if (f3) f3.style.display = 'block';
                }
            });
        }

        const btnBackToStep2 = document.getElementById('btn-back-to-step2');
        if (btnBackToStep2) {
            btnBackToStep2.addEventListener('click', () => {
                goToStep(2);
                const f1 = document.getElementById('cart-step1-footer');
                const f2 = document.getElementById('cart-step2-footer');
                const f3 = document.getElementById('cart-step3-footer');
                if (f1) f1.style.display = 'none';
                if (f2) f2.style.display = 'block';
                if (f3) f3.style.display = 'none';
            });
        }

        // Boutons de modification sur le récapitulatif
        const recapEditCart = document.getElementById('recap-edit-cart-btn');
        if (recapEditCart) {
            recapEditCart.addEventListener('click', () => {
                goToStep(1);
                const f1 = document.getElementById('cart-step1-footer');
                const f2 = document.getElementById('cart-step2-footer');
                const f3 = document.getElementById('cart-step3-footer');
                if (f1) f1.style.display = 'block';
                if (f2) f2.style.display = 'none';
                if (f3) f3.style.display = 'none';
            });
        }

        const recapEditDelivery = document.getElementById('recap-edit-delivery-btn');
        if (recapEditDelivery) {
            recapEditDelivery.addEventListener('click', () => {
                goToStep(2);
                const f1 = document.getElementById('cart-step1-footer');
                const f2 = document.getElementById('cart-step2-footer');
                const f3 = document.getElementById('cart-step3-footer');
                if (f1) f1.style.display = 'none';
                if (f2) f2.style.display = 'block';
                if (f3) f3.style.display = 'none';
            });
        }

        // Bouton final WhatsApp
        const btnSubmitWhatsApp = document.getElementById('btn-submit-whatsapp');
        if (btnSubmitWhatsApp) {
            btnSubmitWhatsApp.addEventListener('click', finalizeWhatsAppOrder);
        }

        // Bouton "Découvrir la carte" dans le panier vide
        const browseBtn = document.getElementById('cart-browse-menu-btn');
        if (browseBtn) {
            browseBtn.addEventListener('click', () => {
                closeDrawer();
                const productsSec = document.getElementById('products');
                if (productsSec) {
                    productsSec.scrollIntoView({ behavior: 'smooth' });
                }
            });
        }

        // Écoute des créneaux
        const slotRadios = document.querySelectorAll('input[name="delivery-slot"]');
        slotRadios.forEach(radio => {
            radio.addEventListener('change', e => {
                if (e.target.checked) {
                    state.deliverySlot = e.target.value;
                    saveState();
                }
            });
        });

        // Délégation d'événements pour les articles du panier
        const listEl = document.getElementById('cart-items-list');
        if (listEl) {
            listEl.addEventListener('click', e => {
                const target = e.target.closest('button');
                if (!target) return;

                const id = target.dataset.id;
                if (target.classList.contains('js-qty-plus')) {
                    updateItemQty(id, 1);
                } else if (target.classList.contains('js-qty-minus')) {
                    updateItemQty(id, -1);
                } else if (target.classList.contains('js-remove-item')) {
                    removeItem(id);
                }
            });
        }

        // Suppléments : Checkboxes & Steppers
        const chantillyCheck = document.getElementById('supp-chantilly-check');
        const tapiocaCheck = document.getElementById('supp-tapioca-check');

        if (chantillyCheck) {
            chantillyCheck.addEventListener('change', e => {
                toggleSupplement('chantilly', e.target.checked);
            });
        }

        if (tapiocaCheck) {
            tapiocaCheck.addEventListener('change', e => {
                toggleSupplement('tapioca', e.target.checked);
            });
        }

        document.querySelectorAll('.js-supp-plus').forEach(btn => {
            btn.addEventListener('click', () => {
                changeSupplementQty(btn.dataset.type, 1);
            });
        });

        document.querySelectorAll('.js-supp-minus').forEach(btn => {
            btn.addEventListener('click', () => {
                changeSupplementQty(btn.dataset.type, -1);
            });
        });

        // Boutons "Ajouter au panier" sur la page
        bindAddToCartButtons();
    }

    function bindAddToCartButtons() {
        document.querySelectorAll('.js-add-to-cart').forEach(button => {
            button.addEventListener('click', e => {
                e.preventDefault();
                const product = {
                    id: button.dataset.id,
                    name: button.dataset.name,
                    price: Number(button.dataset.price),
                    img: button.dataset.img,
                    category: button.dataset.category
                };
                addItem(product);
            });
        });
    }

    /*===================================================================
      INITIALISATION
    ===================================================================*/
    function init() {
        loadState();
        injectCartElements();
        setupEventListeners();
        updateUI();
        updateOrderHours();
        window.setInterval(updateOrderHours, 1000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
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
        generateWhatsAppMessage,
        getOrderSchedule,
        getState: () => ({ ...state })
    };
})();
