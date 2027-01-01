export class CalculatorPage {
  constructor(page) {
    this.page = page;
    this.firstNumber = page.getByLabel('First number');
    this.secondNumber = page.getByLabel('Second number');
    this.operation = page.getByLabel('Operation');
    this.calculateButton = page.getByRole('button', { name: 'Calculate' });
    this.status = page.getByRole('status');
  }

  async goto(url = 'http://127.0.0.1:4175/') {
    await this.page.goto(url);
  }

  async enterNumbers(first, second) {
    await this.firstNumber.fill(first);
    await this.secondNumber.fill(second);
  }

  async selectOperation(operation) {
    await this.operation.selectOption(operation);
  }

  async calculate() {
    await this.calculateButton.click();
  }

  async calculateWithEnter() {
    await this.secondNumber.press('Enter');
  }
}
