/*=============== SHOW MENU ===============*/
const navMenu = document.getElementById('nav-menu'),
      navToggle = document.getElementById('nav-toggle'),
      navClose = document.getElementById('nav-close'),
      navScrim = document.getElementById('nav-scrim')

const setMenuOpen = (isOpen, restoreFocus = false) => {
    if (!navMenu || !navToggle) return

    navMenu.classList.toggle('show-menu', isOpen)
    document.body.classList.toggle('menu-open', isOpen)
    navToggle.setAttribute('aria-expanded', String(isOpen))

    if (isOpen) {
        requestAnimationFrame(() => {
            if (navMenu.classList.contains('show-menu')) navClose?.focus()
        })
    } else if (restoreFocus) {
        navToggle.focus()
    }
}

if (navToggle) {
    navToggle.addEventListener('click', () => {
        setMenuOpen(!navMenu?.classList.contains('show-menu'))
    })
}

if (navClose) {
    navClose.addEventListener('click', () => setMenuOpen(false, true))
}

if (navScrim) {
    navScrim.addEventListener('click', () => setMenuOpen(false, true))
}

/*=============== REMOVE MENU MOBILE ===============*/
const navLink = document.querySelectorAll('.nav__link')
navLink.forEach(link => link.addEventListener('click', () => setMenuOpen(false)))

document.addEventListener('keydown', event => {
    if (!navMenu?.classList.contains('show-menu')) return

    if (event.key === 'Escape') {
        setMenuOpen(false, true)
        return
    }

    if (event.key !== 'Tab') return

    const focusableItems = Array.from(navMenu.querySelectorAll('a[href], button:not([disabled])'))
    const firstItem = focusableItems[0]
    const lastItem = focusableItems[focusableItems.length - 1]

    if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault()
        lastItem.focus()
    } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault()
        firstItem.focus()
    }
})

window.addEventListener('resize', () => {
    if (window.innerWidth > 1320 && navMenu?.classList.contains('show-menu')) {
        setMenuOpen(false)
    }
})

/*=============== ADD SHADOW HEADER ===============*/
const shadowHeader = () =>{
    const header = document.getElementById('header')
    window.scrollY >= 50 ? header.classList.add('shadow-header') 
                         : header.classList.remove('shadow-header')
}
window.addEventListener('scroll', shadowHeader)

/*=============== SWIPER POPULAR ===============*/
const swiperPopular = new Swiper('.popular__swiper', {
    loop: true,
    grabCursor: true,
    slidesPerView: 'auto',
    centeredSlides: true,
    spaceBetween: 24,
})

/*=============== SHOW SCROLL UP ===============*/ 
const scrollUp = () =>{
    const scrollUp = document.getElementById('scroll-up')
    window.scrollY >= 350 ? scrollUp.classList.add('show-scroll') 
                          : scrollUp.classList.remove('show-scroll')
}
window.addEventListener('scroll', scrollUp)

/*=============== SCROLL SECTIONS ACTIVE LINK ===============*/
const sections = document.querySelectorAll('section[id]')
    
const scrollActive = () =>{
    const scrollDown = window.scrollY

    sections.forEach(current =>{
        const sectionHeight = current.offsetHeight,
              sectionTop = current.offsetTop - 90,
              sectionId = current.getAttribute('id'),
              sectionsClass = document.querySelector('.nav__menu a[href*=' + sectionId + ']')

        if(sectionsClass){
            if(scrollDown > sectionTop && scrollDown <= sectionTop + sectionHeight){
                sectionsClass.classList.add('active-link')
            }else{
                sectionsClass.classList.remove('active-link')
            }
        }
    })
}
window.addEventListener('scroll', scrollActive)

/*=============== SCROLL REVEAL ANIMATION ===============*/
if (typeof ScrollReveal !== 'undefined') {
    const sr = ScrollReveal({
        origin: 'top',
        distance: '30px',
        duration: 900,
        delay: 80,
        reset: false,
    })

    sr.reveal('.home__data, .about__data, .popular__header, .recipe__header, .products__header, .contact__data')
    sr.reveal('.home__images', {delay: 150, origin: 'bottom'})
    sr.reveal('.about__img-box, .recipe__media, .contact__media', {delay: 150, origin: 'bottom'})
}
