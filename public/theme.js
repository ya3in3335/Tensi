try { var t = localStorage.getItem('medk_theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) { /* private mode */ }
