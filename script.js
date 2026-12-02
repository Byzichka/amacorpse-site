const menuButton = document.querySelector(".menu-button");
const navigation = document.querySelector("#navigation");
const year = document.querySelector("#year");
const age = document.querySelector("#age");
const feedbackForm = document.querySelector(".feedback-form");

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

if (feedbackForm instanceof HTMLFormElement) {
  const feedbackStatus = feedbackForm.querySelector(".feedback-status");
  const submitButton = feedbackForm.querySelector('button[type="submit"]');

  feedbackForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!(feedbackStatus instanceof HTMLElement) || !(submitButton instanceof HTMLButtonElement)) return;

    const endpoint = feedbackForm.dataset.endpoint?.trim();
    if (!endpoint) {
      feedbackStatus.textContent = "Форма пока настраивается. Попробуй написать позже.";
      feedbackStatus.dataset.state = "error";
      return;
    }

    if (!feedbackForm.reportValidity()) return;

    const formData = new FormData(feedbackForm);
    const payload = {
      category: formData.get("category"),
      name: formData.get("name"),
      message: formData.get("message"),
      website: formData.get("website"),
    };

    submitButton.disabled = true;
    feedbackStatus.textContent = "Отправляем сообщение…";
    feedbackStatus.dataset.state = "pending";

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Feedback request failed with status ${response.status}`);
      }

      feedbackForm.reset();
      feedbackStatus.textContent = "Спасибо! Сообщение отправлено.";
      feedbackStatus.dataset.state = "success";
    } catch (error) {
      console.error("Could not send feedback", error);
      feedbackStatus.textContent = "Не получилось отправить сообщение. Попробуй ещё раз позже.";
      feedbackStatus.dataset.state = "error";
    } finally {
      submitButton.disabled = false;
    }
  });
}