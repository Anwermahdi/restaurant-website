import { MEAL_HIGHLIGHTS } from "../data/meal-highlights.js";
import { instagramLabel, instagramUrl, restaurants } from "../data/restaurants.js";
import { INSTAGRAM_ICON } from "./icons.jsx";
import { sortRecommended } from "../data/recommended.js";
import { cardData } from "./cards/cardData.js";
import RestaurantPhoto from "./RestaurantPhoto.jsx";

// Our own photo files (not a remote URL, which some hosts block).
const isLocal = (src) => typeof src === "string" && src.length > 3 && !/^https?:/i.test(src);

// Friendlier row titles. The filter still uses the real cuisine name.
const LABELS = { Burger: "Burgers", Grill: "Grills", "Fried Chicken": "Fried chicken", Cafe: "Cafes" };
const label = (name) => LABELS[name] || name;

// Story rings: only my own meals for now (menu stories are left off the home page).
const STORY_RINGS = MEAL_HIGHLIGHTS.map(({ restaurant, frames }) => ({ id: restaurant.id, name: restaurant.name, src: frames[0].src, set: "meals", mine: true }));

export function StoriesRow({ onOpenStory }) {
  if (!STORY_RINGS.length) return null;
  return (
    <section className="hs-stories" aria-labelledby="hs-stories-title">
      <h2 id="hs-stories-title" className="hs-title">Stories</h2>
      <ul className="hs-rings">
        {STORY_RINGS.map((ring) => (
          <li key={`${ring.set}-${ring.id}`}>
            <button
              type="button"
              className={`hs-ring ${ring.mine ? "is-mine" : ""}`}
              onClick={(event) => onOpenStory(ring.id, event.currentTarget, ring.set)}
              aria-label={`${ring.name}: ${ring.mine ? "my meal" : "menu"} story. Watch`}
            >
              <span className="hs-ring-photo" aria-hidden="true">
                <img src={ring.src} alt="" loading="lazy" decoding="async" />
              </span>
              <span className="hs-ring-name" aria-hidden="true">{ring.name}</span>
              <span className="hs-ring-kind" aria-hidden="true">{ring.mine ? "My meal" : "Menu"}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const HOME_TYPES = ["Italian", "Burger", "Fried Chicken", "Shawarma", "Pizza", "Malghom", "Grill", "Pasta"];

/** One row per chosen food type. */
export function FoodTypes({ categories, total, onPick, onSeeAll, onOpen }) {
  const items = categories
    .filter((item) => item.name !== "All")
    .map((item) => ({
      ...item,
      places: sortRecommended(
        restaurants.filter((r) => r.cuisine === item.name || (r.tags || []).includes(item.name))
      ),
    }));
  // Only these food types, in this order.
  const rows = HOME_TYPES.map((name) => items.find((item) => item.name === name)).filter((item) => item && item.count > 0);

  return (
    <section className="hs-food" aria-label="Food types">
      {rows.map((item) => (
        <section key={item.name} className="hs-shelf" aria-labelledby={`hs-shelf-${item.name.replace(/\s+/g, "-")}`}>
          <div className="hs-shelf-head">
            <h2 id={`hs-shelf-${item.name.replace(/\s+/g, "-")}`}>{label(item.name)}</h2>
            <button type="button" className="hs-shelf-more" onClick={() => onPick(item.name)}>
              See all {item.count}
            </button>
          </div>
          <ul className="hs-shelf-row">
            {item.places.slice(0, 4).map((r) => (
              <li key={r.id}>
                <div className="hs-mini">
                <button type="button" className="hs-mini-open" onClick={(event) => onOpen(r, event.currentTarget)}>
                  <span className="hs-mini-photo">
                    {isLocal(cardData(r).photo.src) ? (
                      <RestaurantPhoto
                        photo={cardData(r).photo}
                        fit="crop"
                        focus={cardData(r).focus}
                        frameClassName="hs-mini-frame"
                        fallbacks={cardData(r).fallbacks}
                        fallback={r.fallbackImage}
                        fallbackFinal={r.fallbackFinal}
                      />
                    ) : <span aria-hidden="true">{r.name.charAt(0)}</span>}
                  </span>
                  <span className="hs-mini-name">{r.name}</span>
                  <span className="hs-mini-meta">{r.area || "Bahrain"}</span>
                  {r.rating ? (
                    <span className="hs-mini-rating">
                      <b>{Number(r.rating).toFixed(1)}</b> from {Number(r.reviews || 0).toLocaleString("en")} Google reviews
                    </span>
                  ) : null}
                </button>
                {r.instagram ? (
                  <a
                    className="hs-ig"
                    href={instagramUrl(r)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${r.name} on Instagram`}
                  >
                    {INSTAGRAM_ICON}
                    <span>{instagramLabel(r)}</span>
                  </a>
                ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <button type="button" className="hs-all" onClick={onSeeAll}>
        See all {total} restaurants
      </button>
    </section>
  );
}
