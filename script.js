const menuButton = document.querySelector(".menu-button");
const navigation = document.querySelector("#navigation");
const year = document.querySelector("#year");
const age = document.querySelector("#age");
const pageLoader = document.querySelector(".page-loader");

if (pageLoader) {
  const hideLoader = () => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    window.setTimeout(() => {
      pageLoader.classList.add("is-hidden");
      document.body.classList.remove("is-loading");
      pageLoader.setAttribute("aria-hidden", "true");
    }, reduceMotion ? 100 : 850);
  };

  if (document.readyState === "complete") {
    hideLoader();
  } else {
    window.addEventListener("load", hideLoader, { once: true });
  }
}

if (year) {
  year.textContent = String(new Date().getFullYear());
}

if (age?.dataset.birthdate) {
  const [birthYear, birthMonth, birthDay] = age.dataset.birthdate.split("-").map(Number);
  const today = new Date();
  const birthdayThisYear = new Date(today.getFullYear(), birthMonth - 1, birthDay);
  let years = today.getFullYear() - birthYear;

  if (today < birthdayThisYear) {
    years -= 1;
  }

  const lastTwoDigits = years % 100;
  const lastDigit = years % 10;
  const suffix = lastTwoDigits >= 11 && lastTwoDigits <= 14
    ? "лет"
    : lastDigit === 1
      ? "год"
      : lastDigit >= 2 && lastDigit <= 4
        ? "года"
        : "лет";

  age.textContent = `${years} ${suffix}`;
}

if (menuButton && navigation) {
  const closeMenu = () => {
    menuButton.setAttribute("aria-expanded", "false");
    navigation.classList.remove("is-open");
  };

  menuButton.addEventListener("click", () => {
    const isOpen = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!isOpen));
    navigation.classList.toggle("is-open", !isOpen);
  });

  navigation.addEventListener("click", (event) => {
    if (event.target instanceof HTMLAnchorElement) closeMenu();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
}
