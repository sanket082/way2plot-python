import io
import math
import re
import threading

from matplotlib import rc_context
from matplotlib.figure import Figure

lock = threading.Lock()


def validate(data):
    def clean(value, limit):
        if not isinstance(value, str) or len(value) > limit or not value.isprintable():
            raise ValueError
        return value.strip()

    if not isinstance(data, dict) or data['kind'] not in ('Line', 'Pie', 'Bar', 'Area', 'Scatter'):
        raise ValueError
    if not re.fullmatch('#[0-9a-fA-F]{6}', data['color']):
        raise ValueError
    if not isinstance(data['rows'], list) or not 1 <= len(data['rows']) <= 200:
        raise ValueError
    rows = []
    for pair in data['rows']:
        if not isinstance(pair, list) or len(pair) != 2:
            raise ValueError
        label, value = clean(pair[0], 40), float(pair[1])
        if not label or not math.isfinite(value) or abs(value) > 1e12:
            raise ValueError
        if data['kind'] == 'Scatter' and not abs(float(label)) <= 1e12:
            raise ValueError
        rows.append([label, value])
    if data['kind'] == 'Pie':
        values = [v for _, v in rows]
        if min(values) < 0 or max(values) < 1e-30 or len(rows) > 20:
            raise ValueError
    return dict(kind=data['kind'], title=clean(data['title'], 70) or 'Untitled',
                x=clean(data['x'], 40), y=clean(data['y'], 40), color=data['color'], rows=rows)


def render(data, fmt):
    labels, values = zip(*data['rows'])
    x = range(len(labels))
    kind, color = data['kind'], data['color']
    with lock, rc_context({'text.parse_math': False, 'text.color': '#1d2e46',
                           'xtick.color': '#546780', 'ytick.color': '#546780'}):
        fig = Figure(figsize=(10, 6), layout='constrained')
        ax = fig.subplots()
        ax.set_title(data['title'], weight='bold', fontsize=17, pad=22)
        if kind == 'Pie':
            ax.pie(values, labels=labels, startangle=90, autopct='%.1f%%',
                   colors=[color, '#fbb96c', '#65c7bd', '#f08c95', '#aa9cfa', '#8ec3ff'],
                   wedgeprops={'edgecolor': 'white', 'linewidth': 2})
        else:
            ax.set(xlabel=data['x'], ylabel=data['y'])
            ax.set_axisbelow(True)
            ax.grid(axis='y', color='#e5eaf2')
            ax.spines[:].set_visible(False)
            if kind == 'Scatter':
                ax.scatter(list(map(float, labels)), values, color=color, s=70)
            else:
                step = max(1, math.ceil(len(labels) / 12))
                ax.set_xticks(x[::step], labels[::step], rotation=25 if max(map(len, labels)) > 7 else 0)
                if kind == 'Bar':
                    ax.bar(x, values, color=color, width=.62)
                else:
                    if kind == 'Area':
                        ax.fill_between(x, values, color=color, alpha=.15)
                    ax.plot(x, values, color=color, lw=3, marker='o', ms=7, mec='white')
        out = io.BytesIO()
        fig.savefig(out, format=fmt, dpi=144)
        return out.getvalue()
