import { ProductModel } from "../models/product.model.js";
import { BannerModel } from "../models/banner.model.js";

const PRODUCTS_PER_PAGE = 12;
const CATEGORIES = [
  { value: "electronic", slug: "electronics", label: "Electronics" },
  { value: "household", slug: "household", label: "Household" },
  { value: "kitchen", slug: "kitchen", label: "Kitchen" },
  { value: "kids", slug: "kids", label: "Kids" },
];

async function renderProductListing(req, res, selectedCategory = null) {
  try {
    const searchQuery =
      typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const requestedPage = Number.parseInt(req.query.page, 10);
    const safeRequestedPage =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    const filter = { status: "active" };
    if (selectedCategory) {
      filter.category = selectedCategory.value;
    }
    if (searchQuery) {
      filter.$text = { $search: searchQuery };
    }

    const totalProducts = await ProductModel.countDocuments(filter);
    const totalPages = Math.ceil(totalProducts / PRODUCTS_PER_PAGE);
    const currentPage = Math.min(safeRequestedPage, Math.max(totalPages, 1));

    const productQuery = ProductModel.find(filter);
    if (searchQuery) {
      productQuery
        .select({ score: { $meta: "textScore" } })
        .sort({ score: { $meta: "textScore" }, createdAt: -1 });
    } else {
      productQuery.sort({ createdAt: -1, _id: -1 });
    }
    const products = await productQuery
      .skip((currentPage - 1) * PRODUCTS_PER_PAGE)
      .limit(PRODUCTS_PER_PAGE)
      .lean();
    const banners = selectedCategory
      ? []
      : await BannerModel.find({ isActive: true })
          .sort({ order: 1, createdAt: -1 })
          .limit(5)
          .lean();

    let pages;
    if (totalPages <= 7) {
      pages = Array.from({ length: totalPages }, (_, index) => index + 1);
    } else if (currentPage <= 4) {
      pages = [1, 2, 3, 4, 5, null, totalPages];
    } else if (currentPage >= totalPages - 3) {
      pages = [
        1,
        null,
        totalPages - 4,
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ];
    } else {
      pages = [1, null, currentPage - 1, currentPage, currentPage + 1, null, totalPages];
    }

    return res.render(selectedCategory ? "category" : "index", {
      products,
      totalProducts,
      currentPage,
      totalPages,
      pages,
      banners,
      pagePath: selectedCategory ? `/category/${selectedCategory.slug}` : "/",
      categories: CATEGORIES,
      selectedCategory,
      searchQuery,
      listingTitle: selectedCategory?.label || (searchQuery ? "Search Results" : "All Products"),
    });
  } catch (err) {
    console.error("Product Listing Error:", err);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to load products",
      message: "We couldn't load this product listing. Please try again.",
    });
  }
}

async function getProducts(req, res) {
  return renderProductListing(req, res);
}

async function getProductsByCategory(req, res) {
  const slug = req.params.slug.toLowerCase();
  const selectedCategory = CATEGORIES.find((category) => category.slug === slug);

  if (!selectedCategory) {
    return res.status(404).render("admin/error", {
      statusCode: 404,
      title: "Category not found",
      message: "The category you requested does not exist.",
    });
  }

  return renderProductListing(req, res, selectedCategory);
}

export { getProducts, getProductsByCategory };