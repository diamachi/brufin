// Native modal semantics give the sheet focus containment and restore the trigger on close.
export function decide(message: string, action?: string): Promise<boolean> {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'bf-decision';
    dialog.setAttribute('aria-label', message);
    const copy = document.createElement('p');
    copy.textContent = message;
    dialog.append(copy);
    function button(label: string, accept: boolean) {
      const control = document.createElement('button');
      control.textContent = label;
      control.className = accept ? 'bf-btn' : 'px-4';
      control.autofocus = !accept;
      control.onclick = () => dialog.close(accept ? 'yes' : 'no');
      dialog.append(control);
    }
    button(action ? 'Cancel' : 'Close', false);
    if (action) button(action, true);
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'yes');
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}
