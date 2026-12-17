from fpdf import FPDF

OUTS = [
    "/workspace/public/whitepaper.pdf",
    "/workspace/artifacts/XRPL-Jungle-Dex-Whitepaper.pdf",
]

NAVY = (11, 28, 48)
AZURE = (37, 99, 235)
INK = (23, 32, 42)
MIST = (90, 104, 120)
ICE = (241, 245, 249)
LINE = (214, 222, 232)


class Paper(FPDF):
    def header(self):
        if self.page_no() == 1:
            return
        self.set_font("Helvetica", "", 9)
        self.set_text_color(*MIST)
        self.cell(0, 8, "XRPL Jungle Dex  |  User whitepaper  |  December 2026", align="L")
        self.ln(10)

    def footer(self):
        self.set_y(-14)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*MIST)
        self.cell(0, 8, f"{self.page_no()}", align="C")

    def h1(self, text):
        self.ln(2)
        self.set_font("Helvetica", "B", 16)
        self.set_text_color(*NAVY)
        self.multi_cell(0, 8, text)
        self.set_draw_color(*AZURE)
        self.set_line_width(0.6)
        self.line(self.l_margin, self.get_y() + 1, self.w - self.r_margin, self.get_y() + 1)
        self.ln(5)

    def h2(self, text):
        self.ln(1)
        self.set_font("Helvetica", "B", 12)
        self.set_text_color(*AZURE)
        self.multi_cell(0, 7, text)
        self.ln(1)

    def p(self, text):
        self.set_font("Helvetica", "", 11)
        self.set_text_color(*INK)
        self.multi_cell(0, 6, text)
        self.ln(3)

    def bullet(self, text):
        self.set_font("Helvetica", "", 11)
        self.set_text_color(*INK)
        self.set_x(self.l_margin)
        self.cell(6, 6, "-")
        self.multi_cell(0, 6, text)
        self.ln(1)

    def callout(self, title, body):
        self.ln(1)
        y = self.get_y()
        if y > 250:
            self.add_page()
            y = self.get_y()
        self.set_font("Helvetica", "", 10)
        lines = self.multi_cell(self.epw - 8, 5, body, dry_run=True, output="LINES")
        h = 10 + 5 * len(lines) + 6
        self.set_fill_color(*ICE)
        self.rect(self.l_margin, y, self.epw, h, style="F")
        self.set_xy(self.l_margin + 4, y + 3)
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(*NAVY)
        self.cell(0, 6, title)
        self.set_xy(self.l_margin + 4, y + 10)
        self.set_font("Helvetica", "", 10)
        self.set_text_color(*INK)
        self.multi_cell(self.epw - 8, 5, body)
        self.set_y(y + h + 4)


pdf = Paper(format="A4")
pdf.set_auto_page_break(auto=True, margin=18)
pdf.set_margins(18, 16, 18)
pdf.add_page()

pdf.set_fill_color(*NAVY)
pdf.rect(0, 0, 210, 92, style="F")
pdf.set_xy(18, 28)
pdf.set_font("Helvetica", "", 11)
pdf.set_text_color(186, 210, 255)
pdf.cell(0, 6, "USER WHITEPAPER")
pdf.set_xy(18, 38)
pdf.set_font("Helvetica", "B", 28)
pdf.set_text_color(255, 255, 255)
pdf.multi_cell(0, 12, "XRPL Jungle Dex")
pdf.set_x(18)
pdf.set_font("Helvetica", "", 13)
pdf.set_text_color(214, 226, 245)
pdf.multi_cell(120, 7, "A desk for reading and trading tokens on the XRP Ledger, with your own wallet.")
pdf.set_xy(18, 78)
pdf.set_font("Helvetica", "", 10)
pdf.set_text_color(186, 210, 255)
pdf.cell(0, 6, "December 2026")

pdf.set_y(104)
pdf.p(
    "This paper is for people who want to know what the app does before they connect a wallet. It is not an offer of securities, not investment advice, and not a promise that any token will hold its price."
)

pdf.h1("1. What this app is")
pdf.p(
    "XRPL Jungle Dex is a trading desk for tokens that live on the XRP Ledger mainnet. You use it to find a token, see what the market is doing, and, if you choose, buy or sell with a wallet you already control."
)
pdf.p(
    "The app does not hold your keys and it does not hold your funds. Connecting Joey or Xaman shares the account you approve. Every later transaction still has to be approved by you, in that wallet app on the phone or in the browser extension. The site cannot move XRP or tokens on its own, and it does not receive your other accounts."
)

pdf.h1("2. What you can do")
pdf.h2("Read the market")
pdf.p(
    "The home board lists tokens with a live price, change, market cap, liquidity, 24-hour volume, and age. You can sort by 24-hour movers, by age, and by market cap, and switch the board between trending, new, majors, verified, and mainnet. Quotes, logos, and descriptions refresh from xrpl.to. On a token page you can switch the chart between 1 hour, 6 hours, 12 hours, and 24 hours. The order book and a tape of recent buys and sells sit next to the quote."
)
pdf.h2("Find a token")
pdf.p(
    "Search a ticker, an issuer address, or both. The fields are labeled ticker and Issuer Address. If the token is not already on the board, the desk looks it up on the ledger."
)
pdf.h2("Trade")
pdf.p(
    "A market order takes the book that is there, with a slippage bound, and cancels if it does not cross. A limit order rests until the market reaches your price. You can click a level on the order book to fill the ticket. The first time you buy a token, the wallet is also asked to open a trust line. The ledger reserves about 0.2 XRP for it. Opening that line does not pay a desk fee."
)
pdf.h2("See what you hold")
pdf.p(
    "With a wallet connected, the portfolio shows the XRP and tokens that account actually holds, with a dollar value and an XRP value on each line. Next to You pay, the ticket shows how much of that token the wallet already holds and what it is worth. Profit and loss is tracked after the desk fee."
)
pdf.h2("Watch new launches")
pdf.p(
    "Launch watch is off until you turn it on. While it is on, a new issuer shows up in the list and a notice appears. You buy it yourself. Nothing is purchased automatically. The desk checks the issuer in the background and marks a suspicious one with a cobra chicken."
)
pdf.h2("Look up a pool")
pdf.p(
    "The pools tab lists token-to-token liquidity pools. Search two tickers or two issuer addresses to find a pair, with each token's logo on the row. Depositing, withdrawing, and voting on those positions is still being finished."
)

pdf.h1("3. How a trade is approved")
pdf.p(
    "You type the amount you want to pay. The screen shows what you should receive, the current ask and bid, and the desk fee. Nothing is sent until you approve it in your wallet."
)
pdf.bullet("Joey on a phone opens the Joey app on the request that is waiting. If it does not come forward, tap Open Joey to approve at the top of the desk.")
pdf.bullet("Joey in a desktop browser uses the Joey extension.")
pdf.bullet("Xaman on a phone receives a sign request you approve in the Xaman app. If Xaman already knows the account, it can push that request to the phone.")
pdf.bullet("Xaman in a desktop browser uses the same sign request. You can open it from the desk.")
pdf.ln(2)
pdf.p(
    "When the wallet can do it, the trade and the desk fee are one approval, so the fee cannot be skipped while the trade goes through. If the wallet cannot sign that combined request, it shows the trade first and the fee payment right after. You approve each one. A buy under 5 XRP has no fee payment attached."
)
pdf.callout(
    "Connecting is not a blank check",
    "A connection does not let this site move your funds. It does not hand over your seed, your secret numbers, or your other accounts. Every buy, sell, trust line, and fee is a separate approval in your wallet.",
)

pdf.h1("4. What you pay")
pdf.p("A filled trade can cost three different things. They are not the same fee.")
pdf.h2("Desk fee")
pdf.p(
    "0.18% of the trade's XRP size, and never more than 4 XRP. A buy under 5 XRP pays no desk fee. A sell always pays the 0.18%, still capped at 4 XRP. It is a payment to the desk wallet rsrrvV8LPFsXdiJeMVK1Vbg9rTP6jjZgpB. It is shown before you sign. A limit that is only resting does not pay it until the order actually crosses. Trust lines are free of the desk fee."
)
pdf.h2("Network fee")
pdf.p(
    "The XRP Ledger charges its own tiny fee to accept a transaction, on the order of 0.000012 XRP. That fee is burned by the ledger. It does not go to the desk."
)
pdf.h2("Trust-line reserve")
pdf.p(
    "The first time an account holds a given token, the ledger locks about 0.2 XRP as a reserve for that trust line. It is not a fee paid to the desk. It stays reserved while the line is open."
)
pdf.p("There is no charge to connect a wallet, and no charge to look at the board, the charts, or the tape.")

pdf.h1("5. How to read a token")
pdf.bullet("Price, in dollars and in XRP.")
pdf.bullet("Change over 1 hour, 6 hours, 12 hours, or 24 hours. The 1-hour and 24-hour figures follow xrpl.to. The 6-hour and 12-hour figures are measured on the same XRP candles.")
pdf.bullet("Market cap, liquidity, and 24-hour trade volume, taken from xrpl.to and shown in dollars.")
pdf.bullet("Age, counted from when the token was issued.")
pdf.bullet("A chart, the order book, and a tape of recent buys and sells.")
pdf.bullet("Whether your connected wallet already holds the token, what that holding is worth, and whether the trust line is open.")
pdf.ln(2)
pdf.p("A missing logo does not mean the token is unsafe, and a present logo does not mean it is safe.")

pdf.h1("6. The cobra chicken mark")
pdf.p(
    'Some issuer wallets have a history that looks like a rug: a token is created, buyers arrive, and the issuer pulls the liquidity. When the desk recognizes that pattern, it marks the token with a cobra chicken and the line "Jeet Detected, would you trust a cobra chicken?"'
)
pdf.p(
    "The mark is a warning, not a verdict. It can miss a wallet that has not shown that pattern yet. New launches are checked the same way. You can still open the token and trade it yourself."
)

pdf.h1("7. Keeping the page honest")
pdf.p(
    "Prices, market cap, liquidity, and 24-hour volume come from xrpl.to and stay on that source. The desk does not replace a published 24-hour volume with a short sample of recent ledger transactions. Logos are loaded through the desk so they still show when a third-party image host is blocked."
)
pdf.p(
    "The desk refuses to be embedded in another website's frame. A lookalike page cannot sit on top of Connect or the approve buttons and click them for you."
)
pdf.p(
    "You can read markets without connecting anything. A buy or sell is a real ledger transaction and only happens after you approve it in Joey or Xaman. Check the wallet screen before you approve it. The amount, the token, and the destination of the desk fee should match what the desk just showed you."
)

pdf.h1("8. What this app does not do")
pdf.bullet("It does not custody assets. Losing the wallet's own backup means those funds are gone, and this desk cannot restore them.")
pdf.bullet("It does not guarantee a fill, a price, or a profit.")
pdf.bullet('It does not list only "good" tokens. Mainnet includes experiments, copies, and tokens with almost no liquidity.')
pdf.bullet("It is not a bank, and it cannot reverse a ledger transaction after it validates.")
pdf.bullet("The cobra chicken flag is not an audit.")
pdf.bullet("It does not buy new launches for you, and it does not yet move AMM deposits, withdrawals, or votes.")
pdf.ln(2)

pdf.h1("9. Roadmap")
pdf.p("Stage one is the desk you can use now. Stage two is the work in front of that. Stage three is an NFT marketplace that is not built yet. A later stage is a plan, not a feature, and not a promise of a date.")
pdf.h2("Stage one. Live")
for line in [
    "Trade any mainnet token from Joey or Xaman, on desktop and on the phone.",
    "Limit orders, filled from the live order book.",
    "New launch alerts. Nothing is bought for you.",
    "Jeet and rug detection, marked with a cobra chicken.",
    "Real-time data on every token: order book, charts, market cap, liquidity, and volume.",
    "No desk fee on a buy under 5 XRP.",
    "0.18% desk fee on larger trades, capped at 4 XRP.",
    "Clickjack protection, so the desk cannot be framed by another site.",
    "Live quotes from the xrpl.to API.",
]:
    pdf.bullet("LIVE. " + line)
pdf.ln(1)
pdf.h2("Stage two. In progress")
for line, live in [
    ("Find token-to-token liquidity pools by two tickers or two issuer addresses.", True),
    ("Base penetration testing.", True),
    ("Bot swarm test.", False),
    ("Deposit into and withdraw from AMM positions.", False),
    ("Vote on AMM positions.", False),
    ("A public domain for the desk.", False),
]:
    pdf.bullet(("LIVE. " if live else "IN PROGRESS. ") + line)
pdf.ln(1)
pdf.h2("Stage three. NFT marketplace")
for line in [
    "Buy, sell, and auction NFTs.",
    "Trade peer to peer.",
    "Collection price tracing.",
    "Auto-buy for floor sniping.",
]:
    pdf.bullet("IN PROGRESS. " + line)

pdf.h1("10. Risks, in plain words")
pdf.p(
    "Tokens on the XRP Ledger can go to zero. Liquidity can disappear between the moment you read the page and the moment your wallet asks you to sign. A name, a logo, and a ticker can be copied. The issuer address is the identity that matters. If two tokens share a ticker, compare the issuer before you buy."
)
pdf.p(
    "You can lose the XRP you spend. A resting limit stays until it fills, you cancel it, or the ledger's own rules expire it. If the approval screen does not match the ticket, decline it. This paper is not advice to buy, sell, or hold any token, including XRP."
)

pdf.h1("11. A short glossary")
pdf.bullet("XRP. The native coin of the XRP Ledger. You spend it to buy tokens, and you receive it when you sell.")
pdf.bullet("Token. An issued currency, identified by a currency code and an issuer address.")
pdf.bullet("Issuer address. The account that issued the token. The ticker is only a label.")
pdf.bullet("Trust line. Permission for your account to hold a token, with a reserve of about 0.2 XRP.")
pdf.bullet("Order book. The live bids and asks. A market order takes from it. A limit order joins it.")
pdf.bullet("Desk fee. 0.18% of a filled trade, capped at 4 XRP. Buys under 5 XRP pay none. Paid to the desk wallet when you approve it.")
pdf.bullet("AMM. An automated pool that holds two tokens. Finding those pools is live. Moving a position is not finished.")
pdf.bullet("Mainnet. The live XRP Ledger. A signed transaction is final once it validates.")

pdf.ln(4)
pdf.set_font("Helvetica", "I", 10)
pdf.set_text_color(*MIST)
pdf.multi_cell(0, 5, "XRPL Jungle Dex. December 2026. Written to match the current build, including what is live and what is still planned.")

for path in OUTS:
    pdf.output(path)
    print(path)
