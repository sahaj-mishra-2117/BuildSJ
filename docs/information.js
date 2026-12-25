const resourceSelect =
    document.getElementById("links1");

const resourceContainer =
    document.getElementById("resource-link-container");

const resourceDescription =
    document.getElementById("resource-description");

const resourceMedia =
    document.getElementById("resource-media");

const resourceImage =
    document.getElementById("resource-image");

const resourceCredit =
    document.getElementById("resource-credit");

const resourceInfo = {
    "https://www.sanjoseca.gov/your-government/departments-offices/office-of-the-city-manager/emergency-management/emergency-plans": {
        description: "The City of San José's official plans for how it prepares for and responds to emergencies. We share it so our neighbors can see how the city coordinates when something big happens.",
        useWhen: "You want to learn the city's approach ahead of time. It is not a live alert or your household plan.",
        image: "resource-emergency-plans.jpg",
        imageAlt: "The City of San José Emergency Plans web page, with links to the 2024 Emergency Operations Plan and other city plans.",
        credit: "Screenshot of the City of San José Emergency Plans page."
    },
    "https://app.watchduty.org/": {
        description: "A free app and website from a nonprofit that shows wildfire maps and real-time updates. It can help our neighbors follow a fire, but it is not an official government source.",
        useWhen: "A fire is burning and you want to follow it. Always follow official alerts and evacuation orders first.",
        image: "resource-watch-duty.jpg",
        imageAlt: "The Watch Duty app on a phone. The map shows colored fire incident icons across California and the western United States.",
        credit: "Image: Watch Duty media kit.",
        fit: "contain"
    },
    "https://quickmap.dot.ca.gov/": {
        description: "Caltrans QuickMap shows traffic, lane and road closures, and incidents on state highways.",
        useWhen: "You're checking highway conditions before you leave. It does not show every local street and is not a navigation app, so don't use it while driving.",
        image: "resource-quickmap.jpg",
        imageAlt: "Caltrans QuickMap with the California highway map and alert icons.",
        credit: "Screenshot of Caltrans QuickMap."
    },
    "https://www.redcross.org/get-help/how-to-prepare-for-emergencies/mobile-apps.html": {
        description: "Wildfire safety guidance, plus help finding open Red Cross shelters during a disaster.",
        useWhen: "You want help preparing, or you need a safe place to stay.",
        image: "resource-red-cross.jpg",
        imageAlt: "Two American Red Cross volunteers in red vests look at paperwork with a wildfire survivor at a shelter.",
        credit: "Photo: FEMA / Dominick Del Vecchio (public domain)."
    },
    "https://www.sanjoseca.gov/your-government/departments-offices/fire-department": {
        description: "Our city's fire department, with wildfire preparedness guides for homes and families.",
        useWhen: "You're getting your home and household ready. In an emergency, call",
        phoneNumber: "911",
        image: "resource-fire-department.jpg",
        imageAlt: "San José Fire Department fire engines and a red pickup truck parked near a vegetation fire.",
        credit: "Photo: San José Fire Department."
    }
};

resourceSelect.addEventListener("change", function () {

    resourceDescription.textContent = "";
    resourceContainer.textContent = "";

    const selectedOption =
        resourceSelect.options[resourceSelect.selectedIndex];

    const url = selectedOption.value;

    if (!url) {
        hideResourceImage();
        return;
    }

    const info = resourceInfo[url];

    if (info) {
        const description = document.createElement("p");
        description.textContent = info.description;

        const useWhen = document.createElement("p");
        useWhen.className = "resource-use-when";

        const useWhenLabel = document.createElement("strong");
        useWhenLabel.textContent = "Use it when: ";

        useWhen.appendChild(useWhenLabel);
        useWhen.appendChild(document.createTextNode(info.useWhen));
        if (info.phoneNumber) {
            const phoneLink = document.createElement("a");
            phoneLink.className = "emergency-call-link";
            phoneLink.href = "tel:" + info.phoneNumber;
            phoneLink.textContent = info.phoneNumber;
            useWhen.append(phoneLink, document.createTextNode("."));
        }

        resourceDescription.appendChild(description);
        resourceDescription.appendChild(useWhen);
    }

    const link = document.createElement("a");

    link.href = url;

    link.textContent =
        "Open " + selectedOption.textContent.trim();

    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "resource-open-link";

    resourceContainer.appendChild(link);

    if (info && info.image) {
        resourceImage.src = info.image;
        resourceImage.alt = info.imageAlt;
        resourceCredit.textContent = info.credit;
        resourceMedia.classList.toggle("is-contained", info.fit === "contain");
        resourceMedia.hidden = false;
    } else {
        hideResourceImage();
    }

});

function hideResourceImage() {
    resourceMedia.hidden = true;
    resourceMedia.classList.remove("is-contained");
    resourceImage.removeAttribute("src");
    resourceImage.alt = "";
    resourceCredit.textContent = "";
}
