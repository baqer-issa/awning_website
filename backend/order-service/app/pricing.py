from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable, Mapping, Any

CENT = Decimal("0.01")
FREE_SHIPPING_THRESHOLD = Decimal("1000.00")
STANDARD_SHIPPING_COST = Decimal("49.99")
TAX_RATE = Decimal("0.075")


def to_decimal(value: Decimal | str | int) -> Decimal:
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def quantize_cents(amount: Decimal) -> Decimal:
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def format_money(amount: Decimal) -> str:
    return f"{quantize_cents(amount):.2f}"


@dataclass(frozen=True)
class PricedLine:
    product_id: int
    name: str
    quantity: int
    unit_price: Decimal
    line_total: Decimal

    def to_dict(self) -> dict[str, Any]:
        return {
            "product_id": self.product_id,
            "name": self.name,
            "quantity": self.quantity,
            "unit_price": format_money(self.unit_price),
            "line_total": format_money(self.line_total),
        }


@dataclass(frozen=True)
class PricingSummary:
    lines: tuple[PricedLine, ...]
    subtotal: Decimal
    shipping_cost: Decimal
    tax: Decimal
    total: Decimal

    def to_dict(self) -> dict[str, Any]:
        return {
            "lines": [line.to_dict() for line in self.lines],
            "subtotal": format_money(self.subtotal),
            "shipping_cost": format_money(self.shipping_cost),
            "tax": format_money(self.tax),
            "total": format_money(self.total),
        }


def calculate_totals(subtotal: Decimal) -> tuple[Decimal, Decimal, Decimal, Decimal]:
    normalized_subtotal = quantize_cents(to_decimal(subtotal))
    shipping_cost = (
        Decimal("0.00")
        if normalized_subtotal >= FREE_SHIPPING_THRESHOLD
        else STANDARD_SHIPPING_COST
    )
    tax = quantize_cents(normalized_subtotal * TAX_RATE)
    total = quantize_cents(normalized_subtotal + shipping_cost + tax)
    return normalized_subtotal, shipping_cost, tax, total


def calculate_pricing(
    items: Iterable[Any],
    products_by_id: Mapping[int, Mapping[str, Any]],
) -> PricingSummary:
    priced_lines: list[PricedLine] = []
    running_subtotal = Decimal("0.00")

    for item in items:
        product_id = item.product_id
        quantity = item.quantity
        product = products_by_id[product_id]
        unit_price = quantize_cents(to_decimal(product["price"]))
        line_total = quantize_cents(unit_price * quantity)
        running_subtotal += line_total
        priced_lines.append(
            PricedLine(
                product_id=product_id,
                name=str(product["name"]),
                quantity=quantity,
                unit_price=unit_price,
                line_total=line_total,
            )
        )

    subtotal, shipping_cost, tax, total = calculate_totals(running_subtotal)
    return PricingSummary(
        lines=tuple(priced_lines),
        subtotal=subtotal,
        shipping_cost=shipping_cost,
        tax=tax,
        total=total,
    )
