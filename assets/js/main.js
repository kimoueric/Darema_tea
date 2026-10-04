/*=============== SHOW MENU ===============*/
const navMenu = document.getElementById('nav-menu'),
      navToggle = document.getElementById('nav-toggle'),
      navClose = document.getElementById('nav-close')

/* Menu show */
if(navToggle){
    navToggle.addEventListener('click', () =>{
        navMenu.classList.add('show-menu')
    })
}

/* Menu hidden */
if(navClose){
    navClose.addEventListener('click', () =>{
        navMenu.classList.remove('show-menu')
    })
}

/*=============== REMOVE MENU MOBILE ===============*/
const navLink = document.querySelectorAll('.nav__link')

const linkAction = () =>{
    const navMenu = document.getElementById('nav-menu')
    navMenu.classList.remove('show-menu')
}
navLink.forEach(n => n.addEventListener('click', linkAction))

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

/*=============== HERO VIDEO (0:01 -> 0:03) ===============*/
const heroVideo = document.getElementById('hero-video')

if (heroVideo) {
    const START_TIME = 1.0
    const END_TIME = 3.0
    const desktopHero = window.matchMedia('(min-width: 1150px)')
    let isFinished = false

    const setStartTime = () => {
        if (!isFinished && heroVideo.currentTime < START_TIME) {
            heroVideo.currentTime = START_TIME
        }
    }

    const stopAtEnd = () => {
        if (isFinished) return

        if (heroVideo.currentTime >= END_TIME) {
            isFinished = true
            heroVideo.pause()
            heroVideo.currentTime = END_TIME
            return
        }

        if (!heroVideo.paused) {
            requestAnimationFrame(stopAtEnd)
        }
    }

    heroVideo.addEventListener('loadedmetadata', setStartTime)
    heroVideo.addEventListener('canplay', setStartTime)

    heroVideo.addEventListener('play', () => {
        if (isFinished) return
        setStartTime()
        requestAnimationFrame(stopAtEnd)
    })

    heroVideo.addEventListener('timeupdate', () => {
        if (isFinished) return
        if (heroVideo.currentTime >= END_TIME) {
            isFinished = true
            heroVideo.pause()
            heroVideo.currentTime = END_TIME
        }
    })

    if (heroVideo.readyState >= 1) {
        setStartTime()
    }

    const syncHeroVideo = () => {
        if (desktopHero.matches && !isFinished) {
            heroVideo.play().catch(() => {})
        } else {
            heroVideo.pause()
        }
    }

    desktopHero.addEventListener('change', syncHeroVideo)
    syncHeroVideo()
}
